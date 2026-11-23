const path = require('node:path');
const status = require('./status-core');

const WORKER_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
const REQUEST_FILE = /^([^/\\]+)\.json$/;
const COORDINATOR_TAB = 'coordinator';
const PLAIN_TAB = 'claude';
const COORDINATOR_PROMPT = 'Start-up: report the team recap if one is in your context, then read the board in .coord/ and summarize the open work and what you need from me.';
const EXCLUDE_ENTRY = '.coord/';
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_PREFIX_LENGTH = 50;
const FIRST_COLUMN = 1;
const SECOND_COLUMN = 2;

const RESERVED_TABS = new Set([COORDINATOR_TAB, PLAIN_TAB]);

const isWorkerName = (name) => typeof name === 'string' && WORKER_NAME.test(name) && !RESERVED_TABS.has(name);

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

const plainSessionName = (projectFolder) => `${sessionPrefix(projectFolder)}-claude`;

const plainArgs = ({ projectFolder }) => ['--name', plainSessionName(projectFolder)];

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

const newWorkerArgs = ({ projectFolder, pluginDir, name }) => [
  ...commonArgs(pluginDir),
  '--agent', 'toolkit:worker',
  '--name', workerSessionName(projectFolder, name),
  `Read .coord/workers/${name}/brief.md and follow it.`,
];

const recordedSessionId = (sessionRecord) => {
  const sessionId = sessionRecord?.trim();

  return SESSION_ID.test(sessionId ?? '') ? sessionId : undefined;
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

const activeWorkers = (teamJson) => {
  const team = JSON.parse(teamJson);

  if (!Array.isArray(team))
    throw new Error('team.json must be a JSON array.');

  return team
    .filter((entry) => entry?.state === 'active' && isWorkerName(entry.name))
    .map((entry) => entry.name);
};

const REQUEST_ACTIONS = ['open', 'close'];

const requestedAction = (request, name) => {
  if (request === null || typeof request !== 'object' || Array.isArray(request) || request.name !== name)
    return undefined;

  const keys = Object.keys(request).sort().join();

  if (keys === 'name')
    return 'open';

  return keys === 'action,name' && REQUEST_ACTIONS.includes(request.action) ? request.action : undefined;
};

const validateRequest = ({ fileName, content, openTabs, briefExists }) => {
  const fileMatch = REQUEST_FILE.exec(fileName);

  if (!fileMatch || !isWorkerName(fileMatch[1]))
    return { ok: false, reason: `The request file name ${JSON.stringify(fileName)} is not <name>.json with a valid worker name.` };

  const name = fileMatch[1];
  let request;

  try {
    request = JSON.parse(content);
  } catch {
    return { ok: false, name, incomplete: true, reason: 'The request is not valid JSON.' };
  }

  const action = requestedAction(request, name);

  if (!action)
    return { ok: false, name, reason: `The request must be exactly {"name": "${name}"}, optionally with "action": "open" or "close".` };

  if (action === 'close')
    return { ok: true, name, action };

  if (openTabs.includes(name))
    return { ok: false, name, action, reason: `A tab named ${name} is already open.` };

  if (!briefExists(name))
    return { ok: false, name, action, reason: `.coord/workers/${name}/brief.md does not exist.` };

  return { ok: true, name, action };
};

const CLOSABLE = new Set(['idle', 'finished']);
const STILL_RUNNING = new Set(['working', 'stuck', 'permission']);

const turnEndDecision = (stop) => (stop.asks || stop.waits || stop.background > 0 ? 'cancel' : 'close');

const readStatusEvents = (readText) => {
  try {
    return status.parseEvents(readText());
  } catch (error) {
    return error?.code === 'ENOENT' ? [] : undefined;
  }
};

const closeDecision = ({ events, requestedAt, now }) => {
  if (events === undefined)
    return 'wait';

  const ordered = [...events].sort((first, second) => first.t - second.t);
  const boundary = ordered.find((event) => event.t > requestedAt && (event.event === 'Stop' || event.event === 'UserPromptSubmit'));

  if (boundary)
    return boundary.event === 'Stop' ? turnEndDecision(boundary) : 'cancel';

  if (ordered.length === 0)
    return 'close';

  const current = status.sessionState({ id: 'close-check', events: ordered, now, stuckMs: Infinity }).status;

  if (CLOSABLE.has(current))
    return 'close';

  return STILL_RUNNING.has(current) ? 'wait' : 'cancel';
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
  if (role === 'coordinator' || role === 'plain')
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
  plainArgs,
  plainSessionName,
  startMode,
  tabAlreadyOpen,
  withoutFolder,
  activeWorkers,
  closeDecision,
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
