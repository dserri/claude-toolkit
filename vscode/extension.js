const vscode = require('vscode');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const core = require('./core');
const { registerSessionsView } = require('./sessions-view');

let output;
let sessionsView;
let watching = false;

const ENABLED_FOLDERS = 'enabledFolders';
const PLAIN_FOLDERS = 'plainFolders';
const OPEN_CHATS = 'openChats';
const LAST_VERSION = 'lastVersion';
const WHATS_NEW = "What's new";
const CLOSE_CHECK_MS = 2_000;

const coordDir = (folder) => path.join(folder, '.coord');

const statusEventsFile = (sessionId) => path.join(os.homedir(), '.agent-status', 'sessions', `${sessionId}.jsonl`);

const enabledFolders = (context) => context.globalState.get(ENABLED_FOLDERS, []);

const plainFolders = (context) => context.globalState.get(PLAIN_FOLDERS, []);

const isEnabled = (context, folder) => core.isEnabledFolder(enabledFolders(context), folder) && fs.existsSync(coordDir(folder));

const isPlain = (context, folder) => core.isEnabledFolder(plainFolders(context), folder);

const projectsFile = (root) => path.join(coordDir(root), 'projects.json');

const settings = (context) => {
  const config = vscode.workspace.getConfiguration('claudeToolkit');

  return {
    claudePath: config.get('claudePath') || 'claude',
    pluginDir: config.get('pluginDir') || core.defaultPluginDir(fs.realpathSync(context.extensionPath)),
  };
};

const openTabNames = () => vscode.window.terminals.map((terminal) => terminal.name);

const tabsBySession = new Map();
const plainTabs = new WeakMap();
let parkedWorkers = [];
let slotHolderSession = null;

const openTab = ({ name, sessionName, args, folder, claudePath, role }) => {
  const layout = vscode.workspace.getConfiguration('claudeToolkit').get('workerLayout', 'beside');
  const alreadyOpen = core.tabAlreadyOpen({
    tracked: tabsBySession.get(sessionName),
    openTerminals: vscode.window.terminals,
    name,
    openNames: openTabNames(),
  });

  if (alreadyOpen)
    return;

  output.appendLine(`Opening ${name}: ${claudePath} ${JSON.stringify(args)}`);

  const terminal = vscode.window.createTerminal(core.terminalOptions({ name, claudePath, args, folder, role, layout }));

  tabsBySession.set(sessionName, terminal);

  if (role === 'plain')
    plainTabs.set(terminal, name);

  void sessionsView?.publishWindow();
};

const sessionNameOf = (folder, name) => (name === core.COORDINATOR_TAB ? core.coordinatorSessionName(folder) : core.workerSessionName(folder, name));

const readSessionRecord = (folder, sessionName) => {
  const recordFile = path.join(coordDir(folder), 'sessions', `${sessionName}.id`);

  return fs.existsSync(recordFile) ? fs.readFileSync(recordFile, 'utf8') : undefined;
};

const readActiveWorkers = (folder) => {
  const teamFile = path.join(coordDir(folder), 'team.json');

  if (!fs.existsSync(teamFile))
    return [];

  try {
    return core.activeWorkers(fs.readFileSync(teamFile, 'utf8'));
  } catch (error) {
    void vscode.window.showErrorMessage(`Claude Toolkit: cannot read .coord/team.json: ${error.message}`);

    return [];
  }
};

const readBoardFile = (folder, fileName) => {
  const file = path.join(coordDir(folder), fileName);

  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined;
};

const refreshBoard = (folder) => {
  let parked;

  try {
    const slotText = readBoardFile(folder, 'test-slot.md');

    slotHolderSession = core.slotHolder({ projectFolder: folder, slotText });
    parked = core.parkedWorkers({ projectFolder: folder, teamJson: readBoardFile(folder, 'team.json') ?? '[]', slotText });
  } catch (error) {
    output.appendLine(`Cannot read the board for the test slot and parked workers: ${error.message}`);
  }

  if (parked !== undefined)
    parkedWorkers = parked;

  void sessionsView?.publishWindow();
};

const resumeParked = (context, folder, name) => {
  if (!parkedWorkers.some((entry) => entry.name === name))
    return;

  const { claudePath, pluginDir } = settings(context);
  const args = core.resumeWorkerArgs({ projectFolder: folder, pluginDir, name, sessionRecord: readSessionRecord(folder, core.workerSessionName(folder, name)) });

  openTab({ name, sessionName: core.workerSessionName(folder, name), args, folder, claudePath, role: 'worker' });
};

const watchBoard = (context, folder) => {
  const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(coordDir(folder), '{team.json,test-slot.md}'));
  const onChange = () => refreshBoard(folder);

  watcher.onDidCreate(onChange);
  watcher.onDidChange(onChange);
  watcher.onDidDelete(onChange);
  context.subscriptions.push(watcher);
  refreshBoard(folder);
};

const rejectRequest = (requestsDir, fileName, result) => {
  const noteName = result.name ? `${result.name}.rejected.md` : `request-${Date.now()}.rejected.md`;

  fs.writeFileSync(path.join(requestsDir, noteName), `Request ${fileName} rejected: ${result.reason}\n`);
  output.appendLine(`Rejected ${fileName}: ${result.reason}`);
};

const pendingCloses = new Map();
let closeTimer;

const sessionEvents = (folder, sessionName) => {
  const sessionId = core.recordedSessionId(readSessionRecord(folder, sessionName));

  return sessionId ? core.readStatusEvents(() => fs.readFileSync(statusEventsFile(sessionId), 'utf8')) : [];
};

const CANCELLED_REASONS = {
  close: (name) => `${name} is still active (a question, the test slot, background tasks or a new turn), so its tab stays open.`,
  park: (name) => `${name} is not only waiting for the test slot (a question, a finished turn, background tasks or a new turn), so its tab stays open.`,
};

const checkPendingCloses = () => {
  for (const [sessionName, pending] of pendingCloses) {
    if (pending.terminal.exitStatus !== undefined || !vscode.window.terminals.includes(pending.terminal)) {
      pendingCloses.delete(sessionName);
      continue;
    }

    const decision = core.closeDecision({ events: sessionEvents(pending.folder, sessionName), requestedAt: pending.requestedAt, now: Date.now(), action: pending.action });

    if (decision === 'wait')
      continue;

    pendingCloses.delete(sessionName);

    if (decision === 'close') {
      output.appendLine(`Closing ${pending.name} (${pending.action}): its turn has ended.`);
      pending.terminal.dispose();
    } else {
      rejectRequest(pending.requestsDir, `${pending.name}.json`, { name: pending.name, reason: CANCELLED_REASONS[pending.action](pending.name) });
    }
  }

  if (pendingCloses.size === 0 && closeTimer) {
    clearInterval(closeTimer);
    closeTimer = undefined;
  }
};

const requestClose = (folder, name, requestsDir, action) => {
  const sessionName = sessionNameOf(folder, name);
  const terminal = tabsBySession.get(sessionName);

  if (!terminal || !vscode.window.terminals.includes(terminal)) {
    output.appendLine(`${action} ${name}: no tab is open, nothing to do.`);

    return;
  }

  pendingCloses.set(sessionName, { folder, name, terminal, requestsDir, action, requestedAt: Date.now() });
  checkPendingCloses();

  if (pendingCloses.size > 0 && !closeTimer)
    closeTimer = setInterval(checkPendingCloses, CLOSE_CHECK_MS);
};

const openCoordinator = (context, folder) => {
  const { claudePath, pluginDir } = settings(context);
  const args = core.coordinatorArgs({ projectFolder: folder, pluginDir });

  openTab({ name: core.COORDINATOR_TAB, sessionName: core.coordinatorSessionName(folder), args, folder, claudePath, role: 'coordinator' });
};

const CLOSE_REFUSALS = {
  busy: 'team.json still has active or parked workers, so the coordinator stays open.',
  unreadable: 'team.json cannot be read, so the coordinator stays open.',
};

const handleCoordinatorRequest = (context, folder, requestsDir, action, { atStartup }) => {
  if (action === 'open') {
    openCoordinator(context, folder);

    return;
  }

  const decision = core.coordinatorCloseDecision({ atStartup, teamJson: readBoardFile(folder, 'team.json') });

  if (decision === 'discard')
    output.appendLine('Discarded a coordinator close request left over from before this window started.');
  else if (decision === 'close')
    requestClose(folder, core.COORDINATOR_TAB, requestsDir, 'close');
  else
    rejectRequest(requestsDir, 'coordinator.json', { name: core.COORDINATOR_TAB, reason: CLOSE_REFUSALS[decision] });
};

const handleRequest = (context, folder, file, { waitForWrite }) => {
  const fileName = path.basename(file);
  const requestsDir = path.dirname(file);
  let content;

  try {
    content = fs.readFileSync(file, 'utf8');
  } catch {
    return;
  }

  const result = core.validateRequest({
    fileName,
    content,
    openTabs: openTabNames(),
    briefExists: (name) => fs.existsSync(path.join(coordDir(folder), 'workers', name, 'brief.md')),
    sessionRecorded: (name) => core.recordedSessionId(readSessionRecord(folder, core.workerSessionName(folder, name))) !== undefined,
    parkingEnabled: vscode.workspace.getConfiguration('claudeToolkit').get('parkQueuedWorkers', true),
  });

  if (result.incomplete && waitForWrite) {
    output.appendLine(`Waiting for ${fileName} to be fully written.`);

    return;
  }

  fs.rmSync(file, { force: true });

  if (result.action === 'open' || result.action === 'grant')
    pendingCloses.delete(sessionNameOf(folder, result.name));

  if (!result.ok) {
    rejectRequest(requestsDir, fileName, result);

    return;
  }

  fs.rmSync(path.join(requestsDir, `${result.name}.rejected.md`), { force: true });

  if (result.name === core.COORDINATOR_TAB) {
    handleCoordinatorRequest(context, folder, requestsDir, result.action, { atStartup: !waitForWrite });

    return;
  }

  if (result.action === 'close' || result.action === 'park') {
    requestClose(folder, result.name, requestsDir, result.action);

    return;
  }

  const { claudePath, pluginDir } = settings(context);
  const sessionRecord = readSessionRecord(folder, core.workerSessionName(folder, result.name));
  const workerArgs = result.action === 'grant' ? core.grantWorkerArgs : core.requestedWorkerArgs;
  const args = workerArgs({ projectFolder: folder, pluginDir, name: result.name, sessionRecord });

  openTab({ name: result.name, sessionName: core.workerSessionName(folder, result.name), args, folder, claudePath, role: 'worker' });
};

const watchRequests = (context, folder, handle) => {
  const requestsDir = path.join(coordDir(folder), 'requests');

  fs.mkdirSync(requestsDir, { recursive: true });

  for (const fileName of fs.readdirSync(requestsDir).filter((entry) => entry.endsWith('.json')))
    handle(context, folder, path.join(requestsDir, fileName), { waitForWrite: false });

  const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(requestsDir, '*.json'));
  const onWrite = (uri) => handle(context, folder, uri.fsPath, { waitForWrite: true });

  watcher.onDidCreate(onWrite);
  watcher.onDidChange(onWrite);

  return watcher;
};

const watchOnce = (context, folder, handle) => {
  if (watching)
    return;

  context.subscriptions.push(watchRequests(context, folder, handle));
  watching = true;
};

const start = (context, folder) => {
  const { claudePath, pluginDir } = settings(context);

  openCoordinator(context, folder);

  for (const name of readActiveWorkers(folder)) {
    const sessionRecord = readSessionRecord(folder, core.workerSessionName(folder, name));
    const args = core.resumeWorkerArgs({ projectFolder: folder, pluginDir, name, sessionRecord });

    openTab({ name, sessionName: core.workerSessionName(folder, name), args, folder, claudePath, role: 'worker' });
  }

  if (!watching)
    watchBoard(context, folder);

  watchOnce(context, folder, handleRequest);
};

const excludeFile = (folder) => {
  try {
    const gitPath = execFileSync('git', ['-C', folder, 'rev-parse', '--git-path', 'info/exclude'], { cwd: os.homedir(), encoding: 'utf8' }).trim();

    return path.resolve(folder, gitPath);
  } catch {
    return undefined;
  }
};

const addGitExclude = (folder) => {
  const exclude = excludeFile(folder);

  if (!exclude)
    return;

  const current = fs.existsSync(exclude) ? fs.readFileSync(exclude, 'utf8') : '';
  const updated = core.withExcludeEntry(current);

  if (updated === current)
    return;

  fs.mkdirSync(path.dirname(exclude), { recursive: true });
  fs.writeFileSync(exclude, updated);
};

const writeIfMissing = (file, content) => {
  if (!fs.existsSync(file))
    fs.writeFileSync(file, content);
};

const prepareProject = async (context, folder) => {
  await context.globalState.update(ENABLED_FOLDERS, core.withEnabledFolder(enabledFolders(context), folder));
  fs.mkdirSync(path.join(coordDir(folder), 'workers'), { recursive: true });
  writeIfMissing(path.join(coordDir(folder), 'team.json'), '[]\n');
  addGitExclude(folder);
};

const enable = async (context, folder) => {
  if (core.isSameFolder(folder, vscode.workspace.getConfiguration('claudeToolkit').get('supervisorRoot', ''))) {
    void vscode.window.showWarningMessage('Claude Toolkit: this folder is the supervisor root (claudeToolkit.supervisorRoot); enable the coordinator in a project folder.');

    return;
  }

  await prepareProject(context, folder);
  start(context, folder);
};

const writeCoordinatorRequest = (projectFolder, action) => {
  const requestsDir = path.join(coordDir(projectFolder), 'requests');

  fs.mkdirSync(requestsDir, { recursive: true });
  fs.writeFileSync(path.join(requestsDir, 'coordinator.json'), core.coordinatorRequest(action));
};

const projectBrief = (root, name) => path.join(coordDir(root), 'projects', name, 'brief.md');

const openProject = async (context, root, project) => {
  await prepareProject(context, project.folder);

  const link = core.supervisorLink({ projectName: project.name, rootFolder: root, briefPath: projectBrief(root, project.name), tests: project.tests });

  fs.writeFileSync(path.join(coordDir(project.folder), 'supervisor.json'), `${JSON.stringify(link, null, 2)}\n`);
  writeCoordinatorRequest(project.folder, 'open');
  output.appendLine(`Opening project ${project.name} in a new window: ${project.folder}`);
  await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(project.folder), { forceNewWindow: true });
};

const handoffNote = (root, name) => path.join(coordDir(root), 'handoffs', `${name}.md`);

const openHandoff = async (context, root, project) => {
  await context.globalState.update(core.handoffStateKey(project.folder), { notePath: handoffNote(root, project.name), at: Date.now() });
  output.appendLine(`Handing off to ${project.name} in a new window: ${project.folder}`);
  await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(project.folder), { forceNewWindow: true });
};

const readProjects = (root) => (fs.existsSync(projectsFile(root)) ? fs.readFileSync(projectsFile(root), 'utf8') : '');

const handleProjectRequest = (context, root, file, { waitForWrite }) => {
  const fileName = path.basename(file);
  const requestsDir = path.dirname(file);
  let content;

  try {
    content = fs.readFileSync(file, 'utf8');
  } catch {
    return;
  }

  const result = core.validateProjectRequest({
    fileName,
    content,
    projectsJson: readProjects(root),
    resolveInRoot: (relativePath) => core.resolveInRoot(root, relativePath),
    isGitRepo: (folder) => fs.existsSync(path.join(folder, '.git')),
    briefExists: (name) => fs.existsSync(projectBrief(root, name)),
    noteExists: (name) => fs.existsSync(handoffNote(root, name)),
  });

  if (result.incomplete && waitForWrite) {
    output.appendLine(`Waiting for ${fileName} to be fully written.`);

    return;
  }

  fs.rmSync(file, { force: true });

  if (!result.ok) {
    rejectRequest(requestsDir, fileName, result);

    return;
  }

  fs.rmSync(path.join(requestsDir, `${result.name}.rejected.md`), { force: true });

  if (result.action === 'close') {
    writeCoordinatorRequest(result.project.folder, 'close');
    output.appendLine(`Asked the window of ${result.name} to close its coordinator.`);

    return;
  }

  const openAction = result.action === 'handoff' ? openHandoff : openProject;

  openAction(context, root, result.project).catch((error) => {
    rejectRequest(requestsDir, fileName, { name: result.name, reason: `opening the project failed: ${error.message}` });
  });
};

let supervisorRequests;

const watchSupervisorRequests = (context, root, terminal) => {
  supervisorRequests?.watcher.dispose();
  supervisorRequests = { terminal, watcher: watchRequests(context, root, handleProjectRequest) };
};

const stopSupervisorRequests = (terminal) => {
  if (supervisorRequests?.terminal !== terminal)
    return;

  supervisorRequests.watcher.dispose();
  supervisorRequests = undefined;
};

const supervisorRoot = async () => {
  const configured = vscode.workspace.getConfiguration('claudeToolkit').get('supervisorRoot', '');

  if (configured)
    return configured;

  const picked = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, canSelectMany: false, title: 'Folder holding your projects', openLabel: 'Use as supervisor root' });
  const root = picked?.[0]?.fsPath;

  if (root)
    await vscode.workspace.getConfiguration('claudeToolkit').update('supervisorRoot', root, vscode.ConfigurationTarget.Global);

  return root;
};

const prepareSupervisorBoard = (root) => {
  for (const folder of ['projects', 'handoffs'])
    fs.mkdirSync(path.join(coordDir(root), folder), { recursive: true });
  writeIfMissing(projectsFile(root), '[]\n');
  addGitExclude(root);
};

const openSupervisor = async (context) => {
  const root = await supervisorRoot();

  if (!root)
    return;

  const problem = core.supervisorRootProblem(root);

  if (problem) {
    void vscode.window.showWarningMessage(`Claude Toolkit: ${problem}`);

    return;
  }

  if (isEnabled(context, root)) {
    void vscode.window.showWarningMessage('Claude Toolkit: claudeToolkit.supervisorRoot names a folder that runs a project coordinator; set it to the folder that holds your projects.');

    return;
  }

  const sessionName = core.supervisorSessionName(root);
  const ownTab = tabsBySession.get(sessionName);

  if (ownTab && vscode.window.terminals.includes(ownTab)) {
    ownTab.show();

    return;
  }

  if (sessionsView?.focusRunning(sessionName))
    return;

  prepareSupervisorBoard(root);

  const { claudePath, pluginDir } = settings(context);
  const args = core.supervisorArgs({ rootFolder: root, pluginDir, sessionRecord: readSessionRecord(root, sessionName) });

  openTab({ name: core.SUPERVISOR_TAB, sessionName, args, folder: root, claudePath, role: 'supervisor' });
  watchSupervisorRequests(context, root, tabsBySession.get(sessionName));
};

const projectFolder = () => vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;

const withFolder = (action) => () => {
  const folder = projectFolder();

  if (!folder) {
    void vscode.window.showWarningMessage('Claude Toolkit: open a project folder first.');

    return;
  }

  return action(folder);
};

const startEnabled = (context, folder) => {
  if (!isEnabled(context, folder)) {
    void vscode.window.showWarningMessage('Claude Toolkit: this folder is not enabled. Run "Toolkit: Enable coordinator in this folder".');

    return;
  }

  start(context, folder);
};

const storedChats = (context) => core.keptChats(context.workspaceState.get(OPEN_CHATS, []));

const storeChats = (context, change) => {
  const chats = storedChats(context);
  const changed = change(chats);

  if (changed === chats)
    return;

  context.workspaceState.update(OPEN_CHATS, changed).then(undefined, (error) => {
    void vscode.window.showErrorMessage(`Claude Toolkit: could not save the open chats: ${error.message}`);
  });
};

const openChat = (context, folder, name, args) => {
  const { claudePath } = settings(context);

  openTab({ name, sessionName: core.plainSessionName(folder, name), args, folder, claudePath, role: 'plain' });
  storeChats(context, (chats) => core.withChat(chats, name));
};

const startPlain = (context, folder, name = core.PLAIN_TAB) => openChat(context, folder, name, core.plainArgs({ projectFolder: folder, name }));

const chatTaken = (name, sessionName) => core.tabAlreadyOpen({
  tracked: tabsBySession.get(sessionName),
  openTerminals: vscode.window.terminals,
  name,
  openNames: openTabNames(),
});

const newChat = (context, folder) => startPlain(context, folder, core.newChatTab(folder, chatTaken).name);

const restoreChats = (context, folder) => {
  for (const chat of storedChats(context))
    openChat(context, folder, chat.name, core.restoreChatArgs({ projectFolder: folder, ...chat }));
};

const closedByDeveloper = (terminal) => [vscode.TerminalExitReason.User, vscode.TerminalExitReason.Process].includes(terminal.exitStatus?.reason);

const forgetClosedChat = (context, terminal) => {
  const name = plainTabs.get(terminal);

  if (name !== undefined && closedByDeveloper(terminal))
    storeChats(context, (chats) => core.withoutChat(chats, name));
};

const startHandoff = (context, folder) => {
  const key = core.handoffStateKey(folder);
  const entry = context.globalState.get(key);

  if (entry === undefined)
    return;

  context.globalState.update(key, undefined).then(undefined, (error) => output.appendLine(`Cannot clear the handoff for ${folder}: ${error.message}`));

  const notePath = core.freshHandoffNote(entry, Date.now());

  if (!notePath)
    return;

  const { name } = core.newChatTab(folder, chatTaken);

  openChat(context, folder, name, [...core.plainArgs({ projectFolder: folder, name }), core.handoffPrompt(notePath)]);
};

const openOnStartup = async (context, folder) => {
  await context.globalState.update(PLAIN_FOLDERS, core.withEnabledFolder(plainFolders(context), folder));

  if (isEnabled(context, folder)) {
    void vscode.window.showInformationMessage('Claude Toolkit: this folder starts the coordinator, which takes precedence over the plain Claude tab.');

    return;
  }

  startPlain(context, folder);
};

const stopOpening = async (context, folder) => {
  await context.globalState.update(PLAIN_FOLDERS, core.withoutFolder(plainFolders(context), folder));
  await context.globalState.update(ENABLED_FOLDERS, core.withoutFolder(enabledFolders(context), folder));
  await context.workspaceState.update(OPEN_CHATS, []);
  void vscode.window.showInformationMessage('Claude Toolkit: Claude will no longer open automatically in this folder.');
};

const startForMode = (context, folder) => {
  const mode = core.startMode({ coordinatorEnabled: isEnabled(context, folder), plainEnabled: isPlain(context, folder) });

  if (mode === 'coordinator')
    start(context, folder);
  else if (mode === 'plain')
    startPlain(context, folder);
};

const announceVersion = (context) => {
  const current = context.extension.packageJSON.version;
  const notice = core.versionNotice({ previous: context.globalState.get(LAST_VERSION), current });

  if (!notice)
    return;

  const logFailure = (error) => output.appendLine(`Version notice: ${error.message}`);

  context.globalState.update(LAST_VERSION, current).then(undefined, logFailure);
  vscode.window.showInformationMessage(notice, WHATS_NEW).then((choice) => {
    if (choice === WHATS_NEW)
      return vscode.commands.executeCommand('markdown.showPreview', vscode.Uri.joinPath(context.extensionUri, 'CHANGELOG.md'));
  }).then(undefined, logFailure);
};

const activate = (context) => {
  output = vscode.window.createOutputChannel('Claude Toolkit');
  context.subscriptions.push(
    output,
    vscode.commands.registerCommand('claudeToolkit.enable', withFolder((folder) => enable(context, folder))),
    vscode.commands.registerCommand('claudeToolkit.openSupervisor', () => openSupervisor(context)),
    vscode.commands.registerCommand('claudeToolkit.start', withFolder((folder) => startEnabled(context, folder))),
    vscode.commands.registerCommand('claudeToolkit.openOnStartup', withFolder((folder) => openOnStartup(context, folder))),
    vscode.commands.registerCommand('claudeToolkit.stopOpening', withFolder((folder) => stopOpening(context, folder))),
    vscode.window.onDidCloseTerminal((terminal) => {
      forgetClosedChat(context, terminal);
      stopSupervisorRequests(terminal);
    }),
  );
  sessionsView = registerSessionsView(context, tabsBySession, plainTabs, {
    open: withFolder((folder) => newChat(context, folder)),
    recordSession: (name, sessionId) => storeChats(context, (chats) => core.withChatSession(chats, name, sessionId)),
  }, {
    parked: () => parkedWorkers,
    holder: () => slotHolderSession,
    resume: (name) => resumeParked(context, projectFolder(), name),
  });

  announceVersion(context);

  const folder = projectFolder();

  if (!folder)
    return;

  restoreChats(context, folder);
  startHandoff(context, folder);
  startForMode(context, folder);
};

const deactivate = () => {
  if (closeTimer)
    clearInterval(closeTimer);
};

module.exports = { activate, deactivate };
