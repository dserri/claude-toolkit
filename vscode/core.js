const fs = require('node:fs');
const path = require('node:path');
const status = require('./status-core');

const REQUEST_FILE = /^([^/\\]+)\.json$/;
const COORDINATOR_TAB = 'coordinator';
const PLAIN_TAB = 'claude';
const SUPERVISOR_TAB = 'supervisor';
const GRANT_PROMPT = 'The coordinator granted you the test slot while your session was parked: check that .coord/test-slot.md names you as Holder, then continue the validation you were waiting for.';
const COORDINATOR_PROMPT = 'Start-up: report the team recap if one is in your context, then read the board in .coord/ and summarize the open work and what you need from me.';
const SUPERVISOR_PROMPT = 'Start-up: read the board in .coord/ and summarize the projects, their state and what you need from me.';
const SUPERVISOR_DISALLOWED_TOOLS = 'Bash,PowerShell,NotebookEdit,Agent,Workflow,mcp__*';
const TEST_WEIGHTS = ['heavy', 'light'];
const OPEN_MODES = ['window', 'same'];
const DEFAULT_OPEN_MODE = 'window';
const MAX_PROJECT_DEPTH = 2;
const BOARD_DIR = '.coord';
const EXCLUDE_ENTRY = `${BOARD_DIR}/`;
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_PREFIX_LENGTH = 50;
const FIRST_COLUMN = 1;
const SECOND_COLUMN = 2;

const { isChatName, isWorkerName } = status;

const trimHyphens = (value) => value.replace(/^-+|-+$/g, '');

const sessionPrefix = (projectFolder) => {
  const safeName = trimHyphens(path.basename(projectFolder).toLowerCase().replace(/[^a-z0-9]+/g, '-'));
  const prefix = trimHyphens(safeName.slice(0, MAX_PREFIX_LENGTH));

  return prefix || 'project';
};

const assertWorkerName = (name) => {
  if (!isWorkerName(name))
    throw new Error(`Invalid worker name: ${JSON.stringify(name)}`);
};

const workerSessionName = (projectFolder, name) => {
  assertWorkerName(name);

  return `${sessionPrefix(projectFolder)}-${name}`;
};

const commonArgs = (pluginDir) => ['--plugin-dir', pluginDir, '--permission-mode', 'auto'];

const coordinatorSessionName = (projectFolder) => `${sessionPrefix(projectFolder)}-coordinator`;

const plainSessionName = (projectFolder, name = PLAIN_TAB) => `${sessionPrefix(projectFolder)}-${name}`;

const plainArgs = ({ projectFolder, name = PLAIN_TAB }) => ['--name', plainSessionName(projectFolder, name)];

const chatName = (index) => (index === 1 ? PLAIN_TAB : `${PLAIN_TAB}-${index}`);

const newChatTab = (projectFolder, isTaken) => {
  for (let index = 1; ; index++) {
    const name = chatName(index);
    const sessionName = plainSessionName(projectFolder, name);

    if (!isTaken(name, sessionName))
      return { name, sessionName };
  }
};

const withChat = (chats, name) => (chats.some((chat) => chat.name === name) ? chats : [...chats, { name }]);

const withChatSession = (chats, name, sessionId) => {
  if (!chats.some((chat) => chat.name === name && chat.sessionId !== sessionId))
    return chats;

  return chats.map((chat) => (chat.name === name ? { name, sessionId } : chat));
};

const withoutChat = (chats, name) => chats.filter((chat) => chat.name !== name);

const keptChats = (stored) => {
  const kept = [];

  for (const entry of Array.isArray(stored) ? stored : []) {
    if (!isChatName(entry?.name) || kept.some((chat) => chat.name === entry.name))
      continue;

    const sessionId = recordedSessionId(entry.sessionId);

    kept.push(sessionId ? { name: entry.name, sessionId } : { name: entry.name });
  }

  return kept;
};

const restoreChatArgs = ({ projectFolder, name, sessionId }) => {
  if (!isChatName(name))
    throw new Error(`Invalid chat name: ${JSON.stringify(name)}`);

  const recorded = recordedSessionId(sessionId);

  return recorded ? ['--resume', recorded] : plainArgs({ projectFolder, name });
};

const tabAlreadyOpen = ({ tracked, openTerminals, name, openNames }) => (tracked !== undefined && openTerminals.includes(tracked)) || openNames.includes(name);

const startMode = ({ coordinatorEnabled, plainEnabled }) => {
  if (coordinatorEnabled)
    return 'coordinator';

  return plainEnabled ? 'plain' : 'none';
};

const withoutFolder = (folders, folder) => folders.filter((entry) => entry !== folderKey(folder));

const coordinatorArgs = ({ projectFolder, pluginDir }) => [
  ...commonArgs(pluginDir),
  '--agent', 'toolkit:coordinator',
  '--name', coordinatorSessionName(projectFolder),
  COORDINATOR_PROMPT,
];

const supervisorSessionName = (rootFolder) => `${sessionPrefix(rootFolder)}-supervisor`;

const supervisorArgs = ({ rootFolder, pluginDir, sessionRecord }) => {
  const sessionId = recordedSessionId(sessionRecord);
  const fixed = [...commonArgs(pluginDir), '--agent', 'toolkit:supervisor', '--disallowedTools', SUPERVISOR_DISALLOWED_TOOLS];

  return sessionId ? ['--resume', sessionId, ...fixed] : [...fixed, '--name', supervisorSessionName(rootFolder), SUPERVISOR_PROMPT];
};

const supervisorRootProblem = (root) => {
  const problem = 'Set claudeToolkit.supervisorRoot to the absolute path of an existing folder holding your projects.';

  if (typeof root !== 'string' || !path.isAbsolute(root))
    return problem;

  try {
    return fs.statSync(root).isDirectory() ? undefined : problem;
  } catch {
    return problem;
  }
};

const handoffPrompt = (notePath) => `Read the handoff note at ${notePath} and work on the issue it describes with me.`;

const HANDOFF_TTL_MS = 120_000;

const handoffStateKey = (folder) => `pendingHandoff:${folderKey(folder)}`;

const freshHandoffNote = (entry, now) => {
  const fresh = typeof entry?.notePath === 'string' && Number.isFinite(entry.at) && now - entry.at >= 0 && now - entry.at <= HANDOFF_TTL_MS;

  return fresh ? entry.notePath : undefined;
};

const isSameFolder = (first, second) => typeof first === 'string' && typeof second === 'string' && first !== '' && second !== '' && folderKey(first) === folderKey(second);

const newWorkerArgs = ({ projectFolder, pluginDir, name }) => [
  ...commonArgs(pluginDir),
  '--agent', 'toolkit:worker',
  '--name', workerSessionName(projectFolder, name),
  `Read .coord/workers/${name}/brief.md and follow it.`,
];

const recordedSessionId = (sessionRecord) => {
  const sessionId = typeof sessionRecord === 'string' ? sessionRecord.trim() : '';

  return SESSION_ID.test(sessionId) ? sessionId : undefined;
};

const resumeWorkerArgs = ({ projectFolder, pluginDir, name, sessionRecord }) => {
  const sessionName = workerSessionName(projectFolder, name);

  return [
    '--resume', recordedSessionId(sessionRecord) ?? sessionName,
    ...commonArgs(pluginDir),
    '--agent', 'toolkit:worker',
  ];
};

const requestedWorkerArgs = ({ projectFolder, pluginDir, name, sessionRecord }) => {
  const sessionId = recordedSessionId(sessionRecord);

  if (!sessionId)
    return newWorkerArgs({ projectFolder, pluginDir, name });

  assertWorkerName(name);

  return [
    '--resume', sessionId,
    ...commonArgs(pluginDir),
    '--agent', 'toolkit:worker',
    `Read the newest section of .coord/workers/${name}/brief.md and follow it.`,
  ];
};

const grantWorkerArgs = ({ projectFolder, pluginDir, name, sessionRecord }) => {
  assertWorkerName(name);

  const sessionId = recordedSessionId(sessionRecord);

  if (!sessionId)
    throw new Error(`No recorded session for ${workerSessionName(projectFolder, name)}.`);

  return [
    '--resume', sessionId,
    ...commonArgs(pluginDir),
    '--agent', 'toolkit:worker',
    GRANT_PROMPT,
  ];
};

const parseTeam = (teamJson) => {
  const team = JSON.parse(teamJson);

  if (!Array.isArray(team))
    throw new Error('team.json must be a JSON array.');

  return team;
};

const workersInState = (team, state) => team
  .filter((entry) => entry?.state === state && isWorkerName(entry.name))
  .map((entry) => entry.name);

const activeWorkers = (teamJson) => workersInState(parseTeam(teamJson), 'active');

const SLOT_QUEUE = /^Queue:(.*)$/m;
const SLOT_HOLDER = /^Holder: *(\S*)/m;
const NO_SLOT_ENTRY = 'none';

const slotHolder = ({ projectFolder, slotText }) => {
  const holder = SLOT_HOLDER.exec(slotText ?? '')?.[1];

  return holder !== NO_SLOT_ENTRY && isWorkerName(holder) ? workerSessionName(projectFolder, holder) : null;
};

const slotQueue = (slotText) => {
  const line = SLOT_QUEUE.exec(slotText ?? '')?.[1] ?? '';

  return line.split(',').map((entry) => entry.trim()).filter((entry) => entry !== '' && entry !== NO_SLOT_ENTRY);
};

const parkedWorkers = ({ projectFolder, teamJson, slotText }) => {
  let team;

  try {
    team = parseTeam(teamJson);
  } catch {
    return undefined;
  }

  const queue = slotQueue(slotText);

  return workersInState(team, 'parked').map((name) => {
    const index = queue.indexOf(name);

    return { name, sessionName: workerSessionName(projectFolder, name), place: index === -1 ? null : index + 1 };
  });
};

const resumeRequestWorker = ({ request, parked }) => {
  const worker = request?.worker;

  return isWorkerName(worker) && Array.isArray(parked) && parked.some((entry) => entry.name === worker) ? worker : undefined;
};

const WORKER_ACTIONS = ['open', 'close', 'park', 'grant'];
const OPEN_CLOSE_ACTIONS = ['open', 'close'];
const PROJECT_ACTIONS = ['open', 'close', 'handoff'];

const requestedAction = (request, name, actions) => {
  if (request === null || typeof request !== 'object' || Array.isArray(request) || request.name !== name)
    return undefined;

  const keys = Object.keys(request).sort().join();

  if (keys === 'name')
    return 'open';

  return keys === 'action,name' && actions.includes(request.action) ? request.action : undefined;
};

const quotedChoices = (actions) => {
  const quoted = actions.map((action) => `"${action}"`);

  return `${quoted.slice(0, -1).join(', ')} or ${quoted.at(-1)}`;
};

const parseRequest = (content, name, actions) => {
  let request;

  try {
    request = JSON.parse(content);
  } catch {
    return { ok: false, name, incomplete: true, reason: 'The request is not valid JSON.' };
  }

  const action = requestedAction(request, name, actions);

  if (!action)
    return { ok: false, name, reason: `The request must be exactly {"name": "${name}"}, optionally with "action": ${quotedChoices(actions)}.` };

  return { ok: true, name, action };
};

const validateRequest = ({ fileName, content, openTabs, briefExists, sessionRecorded, parkingEnabled = true }) => {
  const fileMatch = REQUEST_FILE.exec(fileName);
  const name = fileMatch?.[1];

  if (name === COORDINATOR_TAB)
    return parseRequest(content, name, OPEN_CLOSE_ACTIONS);

  if (!fileMatch || !isWorkerName(name))
    return { ok: false, reason: `The request file name ${JSON.stringify(fileName)} is not <name>.json with a valid worker name.` };

  const parsed = parseRequest(content, name, WORKER_ACTIONS);

  if (!parsed.ok)
    return parsed;

  const { action } = parsed;

  if (action === 'close')
    return { ok: true, name, action };

  if (action === 'park')
    return parkingEnabled ? { ok: true, name, action } : { ok: false, name, action, reason: 'Parking is switched off on this machine (claudeToolkit.parkQueuedWorkers), so the tab stays open.' };

  if (action === 'grant' && openTabs.includes(name))
    return { ok: false, name, action, reason: `${name} is already running in its tab: send it the grant by message.` };

  if (openTabs.includes(name))
    return { ok: false, name, action, reason: `A tab named ${name} is already open.` };

  if (!briefExists(name))
    return { ok: false, name, action, reason: `.coord/workers/${name}/brief.md does not exist.` };

  if (action === 'grant' && !sessionRecorded(name))
    return { ok: false, name, action, reason: `${name} has no recorded session to resume.` };

  return { ok: true, name, action };
};

const isBoardSegment = (segment) => segment.toLowerCase() === BOARD_DIR;

const projectPathSegments = (projectPath) => {
  if (typeof projectPath !== 'string' || /^[\\/]/.test(projectPath))
    return undefined;

  const segments = projectPath.split(/[\\/]/);
  const safe = segments.every((segment) => segment !== '' && segment !== '.' && segment !== '..' && !segment.includes(':'));

  return safe && segments.length <= MAX_PROJECT_DEPTH && !isBoardSegment(segments[0]) ? segments : undefined;
};

const resolveInRoot = (root, relativePath) => {
  const folder = path.resolve(root, relativePath);

  if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory())
    return undefined;

  const realFolder = fs.realpathSync.native(folder);
  const fromRoot = path.relative(fs.realpathSync.native(root), realFolder);
  const inside = fromRoot !== '' && !fromRoot.startsWith('..') && !path.isAbsolute(fromRoot);

  return inside && !isBoardSegment(fromRoot.split(path.sep)[0]) ? realFolder : undefined;
};

const coordinatorCloseDecision = ({ atStartup, teamJson }) => {
  if (atStartup)
    return 'discard';

  let team;

  try {
    team = parseTeam(teamJson ?? '[]');
  } catch {
    return 'unreadable';
  }

  return workersInState(team, 'active').length > 0 || workersInState(team, 'parked').length > 0 ? 'busy' : 'close';
};

const projectEntryProblem = (entry) => {
  if (!projectPathSegments(entry.path))
    return `its path ${JSON.stringify(entry.path)} must be a relative folder one or two levels below the root, without ".." and outside .coord.`;

  if (!TEST_WEIGHTS.includes(entry.tests))
    return 'its "tests" must be "heavy" or "light".';

  const open = entry.open ?? DEFAULT_OPEN_MODE;

  if (!OPEN_MODES.includes(open))
    return 'its "open" must be "window" or "same".';

  return open === 'same' ? 'same-window projects ("open": "same") are not supported yet; use "window".' : undefined;
};

const findProject = (projectsJson, name) => {
  let projects;

  try {
    projects = JSON.parse(projectsJson);
  } catch {
    return { problem: 'projects.json is not valid JSON.' };
  }

  if (!Array.isArray(projects))
    return { problem: 'projects.json must be a JSON array.' };

  const matches = projects.filter((entry) => entry?.name === name);

  if (matches.length !== 1)
    return { problem: matches.length === 0 ? `projects.json has no project named ${name}.` : `projects.json names ${name} more than once.` };

  return { entry: matches[0] };
};

const validateProjectRequest = ({ fileName, content, projectsJson, resolveInRoot, isGitRepo, briefExists, noteExists }) => {
  const fileMatch = REQUEST_FILE.exec(fileName);
  const name = fileMatch?.[1];

  if (!fileMatch || !status.SESSION_NAME_PART.test(name))
    return { ok: false, reason: `The request file name ${JSON.stringify(fileName)} is not <name>.json with a valid project name.` };

  const parsed = parseRequest(content, name, PROJECT_ACTIONS);

  if (!parsed.ok)
    return parsed;

  const { entry, problem } = findProject(projectsJson, name);

  if (problem)
    return { ok: false, name, reason: problem };

  const entryProblem = projectEntryProblem(entry);

  if (entryProblem)
    return { ok: false, name, reason: `Project ${name}: ${entryProblem}` };

  const folder = resolveInRoot(entry.path);

  if (folder === undefined)
    return { ok: false, name, reason: `Project ${name}: ${entry.path} is not a folder inside the root.` };

  if (!isGitRepo(folder))
    return { ok: false, name, reason: `Project ${name}: ${entry.path} is not a git repository.` };

  if (parsed.action === 'handoff' && !noteExists(name))
    return { ok: false, name, reason: `.coord/handoffs/${name}.md does not exist.` };

  if (parsed.action === 'open' && !briefExists(name))
    return { ok: false, name, reason: `.coord/projects/${name}/brief.md does not exist.` };

  return { ok: true, name, action: parsed.action, project: { name, path: entry.path, tests: entry.tests, open: entry.open ?? DEFAULT_OPEN_MODE, folder } };
};

const supervisorLink = ({ projectName, rootFolder, briefPath, tests }) => ({
  project: projectName,
  supervisor: supervisorSessionName(rootFolder),
  root: rootFolder,
  brief: briefPath,
  tests,
});

const coordinatorRequest = (action) => JSON.stringify(action === 'close' ? { name: COORDINATOR_TAB, action } : { name: COORDINATOR_TAB });

const CLOSABLE = { close: new Set(['idle', 'finished']), park: new Set(['idle', 'slot']) };
const STILL_RUNNING = new Set(['working', 'stuck', 'permission']);

const readStatusEvents = (readText) => {
  try {
    return status.parseEvents(readText());
  } catch (error) {
    return error?.code === 'ENOENT' ? [] : undefined;
  }
};

const closeDecision = ({ events, requestedAt, now, action = 'close' }) => {
  const closable = CLOSABLE[action];

  if (events === undefined)
    return 'wait';

  const ordered = [...events].sort((first, second) => first.t - second.t);
  const boundary = ordered.find((event) => event.t > requestedAt && (event.event === 'Stop' || event.event === 'UserPromptSubmit'));

  if (boundary)
    return boundary.event === 'Stop' && closable.has(status.stopStatus(boundary)) ? 'close' : 'cancel';

  if (ordered.length === 0)
    return 'close';

  const current = status.sessionState({ id: 'close-check', events: ordered, now, stuckMs: Infinity }).status;

  if (closable.has(current))
    return 'close';

  return STILL_RUNNING.has(current) ? 'wait' : 'cancel';
};

const versionNotice = ({ previous, current }) => {
  if (previous === current)
    return undefined;

  return previous ? `Claude Toolkit ${current} is loaded (was ${previous}).` : `Claude Toolkit ${current} is loaded.`;
};

const withExcludeEntry = (excludeText) => {
  const lines = excludeText.split(/\r?\n/).map((line) => line.trim());

  if (lines.includes(EXCLUDE_ENTRY) || lines.includes(`/${EXCLUDE_ENTRY}`))
    return excludeText;

  const separator = excludeText === '' || excludeText.endsWith('\n') ? '' : '\n';

  return `${excludeText}${separator}${EXCLUDE_ENTRY}\n`;
};

const defaultPluginDir = (extensionRealPath) => path.join(extensionRealPath, '..', 'plugins', 'toolkit');

const folderKey = (folder, platform = process.platform) => {
  const resolved = path.resolve(folder);

  return platform === 'win32' ? resolved.toLowerCase() : resolved;
};

const withEnabledFolder = (enabledFolders, folder) => {
  const key = folderKey(folder);

  return enabledFolders.includes(key) ? enabledFolders : [...enabledFolders, key];
};

const isEnabledFolder = (enabledFolders, folder) => enabledFolders.includes(folderKey(folder));

const tabLocation = (role, layout) => {
  if (role === 'coordinator' || role === 'plain' || role === 'supervisor')
    return { viewColumn: FIRST_COLUMN, preserveFocus: false };

  return { viewColumn: layout === 'tabs' ? FIRST_COLUMN : SECOND_COLUMN, preserveFocus: true };
};

const terminalOptions = ({ name, claudePath, args, folder, role, layout }) => ({
  name,
  shellPath: claudePath,
  shellArgs: args,
  cwd: folder,
  isTransient: true,
  location: tabLocation(role, layout),
});

module.exports = {
  COORDINATOR_TAB,
  PLAIN_TAB,
  SUPERVISOR_TAB,
  coordinatorCloseDecision,
  coordinatorRequest,
  isChatName,
  keptChats,
  newChatTab,
  freshHandoffNote,
  handoffPrompt,
  handoffStateKey,
  isSameFolder,
  supervisorArgs,
  supervisorRootProblem,
  supervisorLink,
  supervisorSessionName,
  validateProjectRequest,
  versionNotice,
  plainArgs,
  resolveInRoot,
  restoreChatArgs,
  withChat,
  withChatSession,
  withoutChat,
  plainSessionName,
  startMode,
  tabAlreadyOpen,
  withoutFolder,
  activeWorkers,
  closeDecision,
  grantWorkerArgs,
  parkedWorkers,
  resumeRequestWorker,
  slotHolder,
  coordinatorArgs,
  coordinatorSessionName,
  defaultPluginDir,
  folderKey,
  isEnabledFolder,
  isWorkerName,
  newWorkerArgs,
  readStatusEvents,
  recordedSessionId,
  requestedWorkerArgs,
  resumeWorkerArgs,
  sessionPrefix,
  terminalOptions,
  validateRequest,
  withEnabledFolder,
  workerSessionName,
  withExcludeEntry,
};
