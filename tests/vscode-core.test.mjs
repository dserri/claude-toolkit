import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import core from '../vscode/core.js';

const projectFolder = join('P:', 'repos', 'Rehlko', 'rehlko-portal');
const pluginDir = join('P:', 'clone', 'plugins', 'toolkit');

const validate = (overrides) => core.validateRequest({
  fileName: 'tester.json',
  content: '{"name":"tester"}',
  openTabs: ['coordinator'],
  briefExists: () => true,
  ...overrides,
});

test('session prefix is the folder name made safe for session names', () => {
  assert.equal(core.sessionPrefix(projectFolder), 'rehlko-portal');
  assert.equal(core.sessionPrefix(join('P:', 'repos', 'AND EMILI')), 'and-emili');
  assert.equal(core.sessionPrefix(join('P:', 'repos', '__')), 'project');
});

test('a long folder name is cut to 50 characters, so every worker session name stays within the recorded-name limit', () => {
  const prefix = core.sessionPrefix(join('P:', 'repos', `${'a'.repeat(49)}-${'b'.repeat(30)}`));

  assert.equal(prefix, 'a'.repeat(49));
  assert.equal(core.sessionPrefix(join('P:', 'repos', 'c'.repeat(80))).length, 50);
  assert.match(core.workerSessionName(join('P:', 'repos', 'x'.repeat(200)), 'w'.repeat(40)), /^[a-z0-9][a-z0-9-]{0,99}$/);
});

test('coordinator starts as a new named coordinator session in auto mode', () => {
  const args = core.coordinatorArgs({ projectFolder, pluginDir });

  assert.deepEqual(args.slice(0, -1), [
    '--plugin-dir', pluginDir, '--permission-mode', 'auto',
    '--agent', 'toolkit:coordinator', '--name', 'rehlko-portal-coordinator',
  ]);
  assert.match(args.at(-1), /^Start-up: report the team recap/);
});

test('a new worker gets a fixed opening prompt naming its brief', () => {
  assert.deepEqual(core.newWorkerArgs({ projectFolder, pluginDir, name: 'api-auth' }), [
    '--plugin-dir', pluginDir, '--permission-mode', 'auto',
    '--agent', 'toolkit:worker', '--name', 'rehlko-portal-api-auth',
    'Read .coord/workers/api-auth/brief.md and follow it.',
  ]);
});

const sessionId = '7fa97870-6578-4ed2-b7c9-1dc4c9a2ef09';
const workerTail = ['--plugin-dir', pluginDir, '--permission-mode', 'auto', '--agent', 'toolkit:worker'];

test('an active worker with a session record is resumed by that exact session', () => {
  assert.deepEqual(core.resumeWorkerArgs({ projectFolder, pluginDir, name: 'tester', sessionRecord: `${sessionId}\n` }), ['--resume', sessionId, ...workerTail]);
});

test('an active worker without a usable record is resumed by its session name', () => {
  for (const sessionRecord of [undefined, '', 'not-an-id', `${sessionId} --dangerously-skip-permissions`]) {
    assert.deepEqual(core.resumeWorkerArgs({ projectFolder, pluginDir, name: 'tester', sessionRecord }), ['--resume', 'rehlko-portal-tester', ...workerTail], String(sessionRecord));
  }
});

test('a requested worker with a session record continues that session with a fixed prompt', () => {
  assert.deepEqual(core.requestedWorkerArgs({ projectFolder, pluginDir, name: 'tester', sessionRecord: sessionId }), [
    '--resume', sessionId, ...workerTail, 'Read the newest section of .coord/workers/tester/brief.md and follow it.',
  ]);
});

test('a requested worker without a session record starts a new named session', () => {
  assert.deepEqual(core.requestedWorkerArgs({ projectFolder, pluginDir, name: 'tester', sessionRecord: undefined }),
    core.newWorkerArgs({ projectFolder, pluginDir, name: 'tester' }));
});

test('the worker session name joins the project prefix and the worker name', () => {
  assert.equal(core.workerSessionName(projectFolder, 'api-auth'), 'rehlko-portal-api-auth');
});

test('session arguments refuse an invalid worker name', () => {
  for (const name of ['../x', 'a b', 'Tester', 'coordinator', 'claude', '', 'x'.repeat(41)]) {
    assert.throws(() => core.newWorkerArgs({ projectFolder, pluginDir, name }), /Invalid worker name/, name);
    assert.throws(() => core.resumeWorkerArgs({ projectFolder, pluginDir, name }), /Invalid worker name/, name);
    assert.throws(() => core.resumeWorkerArgs({ projectFolder, pluginDir, name, sessionRecord: sessionId }), /Invalid worker name/, name);
    assert.throws(() => core.requestedWorkerArgs({ projectFolder, pluginDir, name, sessionRecord: sessionId }), /Invalid worker name/, name);
    assert.throws(() => core.workerSessionName(projectFolder, name), /Invalid worker name/, name);
  }
});

test('worker names follow the pattern and leave out the coordinator tab', () => {
  for (const name of ['tester', 'api-auth', '9lives', 'a'.repeat(40)]) {
    assert.equal(core.isWorkerName(name), true, name);
  }

  for (const name of ['-x', 'a_b', 'a.b', 'a/b', 'a\\b', 'a"b', 'a;b', 'a$b', 'a b', 'A', 'coordinator', 'claude', 'a'.repeat(41), 42]) {
    assert.equal(core.isWorkerName(name), false, String(name));
  }
});

test('only active workers with valid names are reopened', () => {
  const team = JSON.stringify([
    { name: 'tester', role: 'Tests', state: 'active' },
    { name: 'docs', role: 'Docs', state: 'done' },
    { name: '../evil', role: 'x', state: 'active' },
    { name: 'api', role: 'API', state: 'active' },
  ]);

  assert.deepEqual(core.activeWorkers(team), ['tester', 'api']);
});

test('a team list that is not a JSON array is an error', () => {
  assert.throws(() => core.activeWorkers('{"name":"tester"}'), /JSON array/);
  assert.throws(() => core.activeWorkers('not json'), SyntaxError);
});

test('a valid request opens the named worker', () => {
  assert.deepEqual(validate({}), { ok: true, name: 'tester', action: 'open' });
  assert.deepEqual(validate({ content: '{"name":"tester","action":"open"}' }), { ok: true, name: 'tester', action: 'open' });
});

test('a close request needs no brief and may name a tab that is not open, or one that is', () => {
  for (const overrides of [{}, { openTabs: ['coordinator', 'tester'] }, { briefExists: () => false }])
    assert.deepEqual(validate({ content: '{"action":"close","name":"tester"}', ...overrides }), { ok: true, name: 'tester', action: 'close' }, JSON.stringify(overrides));
});

test('hostile or malformed requests are rejected with a reason', () => {
  const cases = [
    [{ fileName: '..json' }, /not <name>.json/],
    [{ fileName: 'a b.json' }, /not <name>.json/],
    [{ fileName: 'tester.txt' }, /not <name>.json/],
    [{ fileName: 'supervisor.json', content: '{"name":"supervisor"}' }, /not <name>.json/],
    [{ fileName: 'x;calc.json', content: '{"name":"x;calc"}' }, /not <name>.json/],
    [{ content: 'nope' }, /not valid JSON/],
    [{ content: '{"name":"other"}' }, /exactly/],
    [{ content: '{"name":"tester","prompt":"rm -rf /"}' }, /exactly/],
    [{ content: '{"name":"tester","action":"delete"}' }, /exactly/],
    [{ content: '{"name":"tester","action":"CLOSE"}' }, /exactly/],
    [{ content: '{"name":"tester","action":["close"]}' }, /exactly/],
    [{ content: '{"name":"tester","action":"close","prompt":"x"}' }, /exactly/],
    [{ content: '{"name":"other","action":"close"}' }, /exactly/],
    [{ content: '{"action":"close"}' }, /exactly/],
    [{ content: '["tester"]' }, /exactly/],
    [{ content: 'null' }, /exactly/],
    [{ openTabs: ['coordinator', 'tester'] }, /already open/],
    [{ briefExists: () => false }, /brief.md does not exist/],
  ];

  for (const [overrides, reason] of cases) {
    const result = validate(overrides);

    assert.equal(result.ok, false, JSON.stringify(overrides));
    assert.match(result.reason, reason, JSON.stringify(overrides));
  }
});

test('only unreadable JSON is marked incomplete, so a request still being written can wait', () => {
  assert.equal(validate({ content: '{"name":"tes' }).incomplete, true);
  assert.equal(validate({ content: '' }).incomplete, true);

  for (const overrides of [{ fileName: 'a b.json' }, { content: '{"name":"other"}' }, { openTabs: ['tester'] }, { briefExists: () => false }]) {
    assert.equal(validate(overrides).incomplete, undefined, JSON.stringify(overrides));
  }
});

test('the brief check receives the validated name', () => {
  const asked = [];

  validate({ briefExists: (name) => asked.push(name) > 0 });
  assert.deepEqual(asked, ['tester']);
});

test('the Git exclude entry is added once', () => {
  assert.equal(core.withExcludeEntry(''), '.coord/\n');
  assert.equal(core.withExcludeEntry('# git ls-files\n*.log'), '# git ls-files\n*.log\n.coord/\n');
  assert.equal(core.withExcludeEntry('*.log\n'), '*.log\n.coord/\n');
  assert.equal(core.withExcludeEntry('*.log\n.coord/\n'), '*.log\n.coord/\n');
  assert.equal(core.withExcludeEntry('/.coord/\r\n'), '/.coord/\r\n');
});

test('tabs run Claude directly, are never restored by VS Code, and place workers by the chosen layout', () => {
  const args = ['--agent', 'toolkit:worker'];
  const options = (role, layout) => core.terminalOptions({ name: role, claudePath: 'claude', args, folder: projectFolder, role, layout });

  assert.deepEqual(options('coordinator', 'beside'), {
    name: 'coordinator', shellPath: 'claude', shellArgs: args, cwd: projectFolder, isTransient: true,
    location: { viewColumn: 1, preserveFocus: false },
  });
  assert.deepEqual(options('coordinator', 'tabs').location, { viewColumn: 1, preserveFocus: false });
  assert.deepEqual(options('worker', 'beside').location, { viewColumn: 2, preserveFocus: true });
  assert.deepEqual(options('worker', undefined).location, { viewColumn: 2, preserveFocus: true });
  assert.deepEqual(options('worker', 'tabs').location, { viewColumn: 1, preserveFocus: true });
});

test('enablement is keyed by the resolved folder, case-insensitive on Windows only', () => {
  assert.equal(core.folderKey('P:\\Repos\\Rehlko\\Portal', 'win32'), core.folderKey('p:\\repos\\rehlko\\portal', 'win32'));
  assert.equal(core.folderKey('/repos/App', 'linux'), core.folderKey('/repos/App', 'linux'));
  assert.notEqual(core.folderKey('/repos/App', 'linux'), core.folderKey('/repos/app', 'linux'));
});

test('a folder is enabled only after it was recorded, and recording it twice keeps one entry', () => {
  const folder = join('P:', 'repos', 'Rehlko', 'rehlko-portal');
  const once = core.withEnabledFolder([], folder);

  assert.equal(core.isEnabledFolder([], folder), false);
  assert.equal(core.isEnabledFolder(once, folder), true);
  assert.deepEqual(core.withEnabledFolder(once, folder), once);
  assert.equal(core.isEnabledFolder(once, join('P:', 'repos', 'Rehlko', 'api')), false);
});

test('a plain Claude tab starts without agent, plugin or prompt, named after the project', () => {
  assert.deepEqual(core.plainArgs({ projectFolder }), ['--name', 'rehlko-portal-claude']);
  assert.equal(core.plainSessionName(projectFolder), 'rehlko-portal-claude');
  assert.equal(core.PLAIN_TAB, 'claude');
  assert.deepEqual(core.terminalOptions({ name: 'claude', claudePath: 'claude', args: [], folder: projectFolder, role: 'plain', layout: 'tabs' }).location, { viewColumn: 1, preserveFocus: false });
});

test('a tracked tab counts as open whatever its title, so a renamed plain tab is not opened twice', () => {
  const renamedPlain = { name: 'test-chat' };
  const openTerminals = [renamedPlain];

  assert.equal(core.tabAlreadyOpen({ tracked: renamedPlain, openTerminals, name: 'claude', openNames: ['test-chat'] }), true);
  assert.equal(core.tabAlreadyOpen({ tracked: renamedPlain, openTerminals: [], name: 'claude', openNames: [] }), false);
  assert.equal(core.tabAlreadyOpen({ tracked: undefined, openTerminals, name: 'tester', openNames: ['tester'] }), true);
  assert.equal(core.tabAlreadyOpen({ tracked: undefined, openTerminals, name: 'claude', openNames: ['test-chat'] }), false);
});

test('the coordinator takes precedence over plain mode, and nothing starts without either', () => {
  assert.equal(core.startMode({ coordinatorEnabled: true, plainEnabled: true }), 'coordinator');
  assert.equal(core.startMode({ coordinatorEnabled: true, plainEnabled: false }), 'coordinator');
  assert.equal(core.startMode({ coordinatorEnabled: false, plainEnabled: true }), 'plain');
  assert.equal(core.startMode({ coordinatorEnabled: false, plainEnabled: false }), 'none');
});

test('stopping removes only that folder from a record, case-insensitively on Windows', () => {
  const portal = join('P:', 'repos', 'Rehlko', 'rehlko-portal');
  const api = join('P:', 'repos', 'Rehlko', 'api');
  const folders = core.withEnabledFolder(core.withEnabledFolder([], portal), api);

  assert.deepEqual(core.withoutFolder(folders, portal), [core.folderKey(api)]);
  assert.deepEqual(core.withoutFolder(folders, join('P:', 'repos', 'other')), folders);
});

test('the plugin folder defaults to plugins/toolkit next to the extension folder', () => {
  assert.equal(core.defaultPluginDir(join('P:', 'clone', 'vscode')), join('P:', 'clone', 'plugins', 'toolkit'));
});

describe('closeDecision', () => {
  const requestedAt = 1_000_000;
  const at = (offset, event, extra = {}) => ({ t: requestedAt + offset, event, promptId: extra.promptId ?? 'p1', ...extra });
  const decide = (events) => core.closeDecision({ events, requestedAt, now: requestedAt + 60_000 });

  test('closes a worker whose turn already ended as finished, or that has no session or never had a prompt', () => {
    assert.equal(decide([at(-9000, 'UserPromptSubmit'), at(-1000, 'Stop', { asks: false, background: 0 })]), 'close');
    assert.equal(decide([]), 'close');
    assert.equal(decide([at(-5000, 'SessionStart')]), 'close');
  });

  test('waits while the last turn is still running, then follows how it ends', () => {
    const running = [at(-9000, 'UserPromptSubmit'), at(-500, 'PostToolUse', { tool: 'SendMessage' })];

    assert.equal(decide(running), 'wait');
    assert.equal(decide([at(-9000, 'UserPromptSubmit'), at(-500, 'PermissionRequest', { tool: 'Bash' })]), 'wait');
    assert.equal(decide([...running, at(2000, 'Stop', { asks: false, background: 0 })]), 'close');
    assert.equal(decide([...running, at(2000, 'Stop', { asks: true })]), 'cancel');
    assert.equal(decide([...running, at(2000, 'Stop', { waits: true })]), 'cancel');
    assert.equal(decide([...running, at(2000, 'Stop', { background: 1 })]), 'cancel');
  });

  test('cancels when the worker is still active: it asked, waits for the slot, runs background work, or a new turn starts', () => {
    const turn = [at(-9000, 'UserPromptSubmit')];

    assert.equal(decide([...turn, at(-1000, 'Stop', { asks: true })]), 'cancel');
    assert.equal(decide([...turn, at(-1000, 'Stop', { waits: true })]), 'cancel');
    assert.equal(decide([...turn, at(-1000, 'Stop', { background: 2 })]), 'cancel');
    assert.equal(decide([...turn, at(-1000, 'Stop', {}), at(3000, 'UserPromptSubmit', { promptId: 'p2' })]), 'cancel');
  });

  test('only a missing status file means the session ended; any other read failure keeps the close waiting', () => {
    const failing = (code) => () => {
      throw Object.assign(new Error(code), { code });
    };

    assert.deepEqual(core.readStatusEvents(failing('ENOENT')), []);
    assert.equal(core.readStatusEvents(failing('EBUSY')), undefined);
    assert.equal(core.readStatusEvents(failing('EACCES')), undefined);
    assert.deepEqual(core.readStatusEvents(() => '{"t":5,"event":"Stop"}\n{"t":6,"ev'), [{ t: 5, event: 'Stop' }]);
    assert.equal(decide([]), 'close');
    assert.equal(core.closeDecision({ events: undefined, requestedAt, now: requestedAt }), 'wait');
  });

  test('a new turn started after the request cancels, even when it has already finished by the next check', () => {
    const compactedAtNewTurn = [
      at(-9000, 'SessionStart'),
      at(1000, 'UserPromptSubmit', { promptId: 'p2' }),
      at(2000, 'Stop', { promptId: 'p2' }),
    ];

    assert.equal(decide(compactedAtNewTurn), 'cancel');
  });

  test('when the hook compacted away a finished Stop before the check, the new prompt cancels: the tab stays open', () => {
    assert.equal(decide([at(-9000, 'SessionStart'), at(1000, 'UserPromptSubmit', { promptId: 'p2' })]), 'cancel');
  });
});

test('the shape rejection names every accepted action, and parking defaults to on', () => {
  assert.match(validate({ content: '{"name":"tester","action":"sleep"}' }).reason, /"open", "close", "park" or "grant"/);
  assert.deepEqual(validate({ content: '{"name":"tester","action":"park"}' }), { ok: true, name: 'tester', action: 'park' });
});

test('a grant is checked for an open tab before the brief and the recorded session', () => {
  const grant = (overrides) => validate({ content: '{"name":"tester","action":"grant"}', sessionRecorded: () => true, ...overrides });

  assert.match(grant({ openTabs: ['tester'], briefExists: () => false, sessionRecorded: () => false }).reason, /already running/);
  assert.match(grant({ briefExists: () => false, sessionRecorded: () => false }).reason, /brief\.md does not exist/);
  assert.match(grant({ sessionRecorded: () => false }).reason, /no recorded session/);
  assert.deepEqual(grant({}), { ok: true, name: 'tester', action: 'grant' });
});

test('an open request does not consult the session record', () => {
  assert.deepEqual(validate({ sessionRecorded: () => false }), { ok: true, name: 'tester', action: 'open' });
});

test('the slot holder is read from test-slot.md as a session name, or null', () => {
  const holder = (slotText) => core.slotHolder({ projectFolder, slotText });

  assert.equal(holder('Holder: tester\nSince: 2026-12-02T10:00:00Z\nQueue: none\n'), 'rehlko-portal-tester');
  assert.equal(holder('Holder: tester\r\nSince: -\r\nQueue: none\r\n'), 'rehlko-portal-tester');
  for (const slotText of [undefined, '', 'Holder: none\nSince: -\nQueue: none\n', 'Holder:\nSince: -\n', 'Holder: Tester\n', 'Holder: ../x\n', 'Holder: coordinator\n', 'Queue: tester\n'])
    assert.equal(holder(slotText), null, JSON.stringify(slotText));
});

describe('supervisor', () => {
  const root = join('P:', 'repos');
  const entry = { name: 'api', path: 'api', role: 'API', state: 'active', tests: 'light', open: 'window' };
  const validateProject = (overrides = {}, entryOverrides = {}) => core.validateProjectRequest({
    fileName: 'api.json',
    content: '{"name":"api"}',
    projectsJson: JSON.stringify([{ ...entry, ...entryOverrides }]),
    resolveInRoot: (relativePath) => join(root, relativePath),
    isGitRepo: () => true,
    briefExists: () => true,
    ...overrides,
  });

  test('the supervisor tab opens in the first column and takes focus, whatever the layout', () => {
    for (const layout of ['beside', 'tabs'])
      assert.deepEqual(core.terminalOptions({ name: 'supervisor', claudePath: 'claude', args: [], folder: root, role: 'supervisor', layout }).location, { viewColumn: 1, preserveFocus: false });
  });

  test('a valid open request returns the project with its resolved folder', () => {
    assert.deepEqual(validateProject(), { ok: true, name: 'api', action: 'open', project: { name: 'api', path: 'api', tests: 'light', open: 'window', folder: join(root, 'api') } });
  });

  test('a two-level path with backslashes is accepted', () => {
    assert.equal(validateProject({}, { path: 'client\\api' }).project.folder, join(root, 'client\\api'));
    assert.equal(validateProject({}, { path: 'a\\b\\c' }).ok, false);
  });

  test('drive-relative, stream and dot segments are rejected before the file system is asked', () => {
    for (const badPath of ['C:api', 'api:stream', './api', 'api/.', 'a/b/c', '', 7]) {
      let asked = false;
      const result = validateProject({ resolveInRoot: () => { asked = true; return root; } }, { path: badPath });

      assert.equal(result.ok, false, String(badPath));
      assert.match(result.reason, /relative folder one or two levels below the root/, String(badPath));
      assert.equal(asked, false, String(badPath));
    }
  });

  test('a projects.json that is not an array is rejected with its reason', () => {
    assert.equal(validateProject({ projectsJson: '{}' }).reason, 'projects.json must be a JSON array.');
    assert.equal(validateProject({ projectsJson: 'nope' }).reason, 'projects.json is not valid JSON.');
  });

  test('the forwarded coordinator requests are accepted by a project window', () => {
    for (const action of ['open', 'close'])
      assert.deepEqual(core.validateRequest({ fileName: 'coordinator.json', content: core.coordinatorRequest(action), openTabs: [], briefExists: () => false }), { ok: true, name: 'coordinator', action });
  });

  test('a supervisor link names the brief the coordinator reads', () => {
    assert.deepEqual(core.supervisorLink({ projectName: 'api', rootFolder: root, briefPath: join(root, '.coord', 'projects', 'api', 'brief.md'), tests: 'heavy' }), {
      project: 'api', supervisor: 'repos-supervisor', root, brief: join(root, '.coord', 'projects', 'api', 'brief.md'), tests: 'heavy',
    });
  });

  test('a coordinator request accepts only open and close, a project request also handoff', () => {
    assert.match(core.validateRequest({ fileName: 'coordinator.json', content: '{"name":"coordinator","action":"park"}', openTabs: [], briefExists: () => true }).reason, /"open" or "close".$/);
    assert.match(validateProject({ content: '{"name":"api","action":"grant"}' }).reason, /"open", "close" or "handoff".$/);
  });

  test('a project folder resolves inside the root, never through a link out of it or into the board', (t) => {
    const base = mkdtempSync(join(tmpdir(), 'toolkit-root-'));
    t.after(() => rmSync(base, { recursive: true, force: true }));
    const rootDir = join(base, 'root');
    const outside = join(base, 'outside');

    for (const folder of [join(rootDir, 'api'), join(rootDir, 'client', 'web'), join(rootDir, '.coord', 'x'), outside])
      mkdirSync(folder, { recursive: true });
    symlinkSync(outside, join(rootDir, 'escape'), 'junction');
    symlinkSync(join(rootDir, '.coord', 'x'), join(rootDir, 'board'), 'junction');

    assert.equal(core.resolveInRoot(rootDir, 'api'), realpathSync.native(join(rootDir, 'api')));
    assert.equal(core.resolveInRoot(rootDir, 'client/web'), realpathSync.native(join(rootDir, 'client', 'web')));
    for (const relativePath of ['escape', 'board', '.coord/x', 'missing', '.'])
      assert.equal(core.resolveInRoot(rootDir, relativePath), undefined, relativePath);
  });

  test('a path into the root board is rejected before the file system is asked', () => {
    for (const badPath of ['.coord/x', '.Coord/x'])
      assert.match(validateProject({ resolveInRoot: () => assert.fail('asked') }, { path: badPath }).reason, /outside .coord/);
  });

  test('a coordinator close is discarded at start-up and refused while workers are active, parked or team.json is unreadable', () => {
    const decide = (teamJson, atStartup = false) => core.coordinatorCloseDecision({ atStartup, teamJson });

    assert.equal(decide('[{"name":"tester","state":"active"}]', true), 'discard');
    assert.equal(decide('[{"name":"tester","state":"active"}]'), 'busy');
    assert.equal(decide('[{"name":"tester","state":"parked"}]'), 'busy');
    assert.equal(decide('[{"name":"tes'), 'unreadable');
    assert.equal(decide('{}'), 'unreadable');
    assert.equal(decide('[{"name":"tester","state":"done"}]'), 'close');
    assert.equal(decide(undefined), 'close');
  });

  test('supervisor is reserved: it is never a worker name', () => {
    assert.equal(core.validateRequest({ fileName: 'supervisor.json', content: '{"name":"supervisor"}', openTabs: [], briefExists: () => true }).ok, false);
  });
});

test('the version notice names a new or changed version once, and nothing when it is unchanged', () => {
  assert.equal(core.versionNotice({ previous: undefined, current: '1.0.0' }), 'Claude Toolkit 1.0.0 is loaded.');
  assert.equal(core.versionNotice({ previous: '1.0.0', current: '1.1.0' }), 'Claude Toolkit 1.1.0 is loaded (was 1.0.0).');
  assert.equal(core.versionNotice({ previous: '1.1.0', current: '1.1.0' }), undefined);
});

test('the supervisor root and a coordinator folder are the same folder only by folder key', () => {
  assert.equal(core.isSameFolder(join('P:', 'repos'), join('P:', 'repos', '.')), true);
  assert.equal(core.isSameFolder(join('P:', 'repos'), join('P:', 'repos', 'api')), false);
  for (const root of ['', undefined, null])
    assert.equal(core.isSameFolder(join('P:', 'repos'), root), false, String(root));
});
