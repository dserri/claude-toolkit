// Black-box tests for the add-supervisor change, written from its proposal and specs only.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const core = createRequire(import.meta.url)('../vscode/core.js');

const guardHook = fileURLToPath(new URL('../plugins/toolkit/hooks/supervisor-guard.mjs', import.meta.url));
const startHook = fileURLToPath(new URL('../plugins/toolkit/hooks/session-start.mjs', import.meta.url));

const DISALLOWED = 'Bash,PowerShell,NotebookEdit,Agent,Workflow,mcp__*';
const rootFolder = join(tmpdir(), 'My Repos.Client!!');
const rootPrefix = 'my-repos-client';
const pluginDir = join(tmpdir(), 'ext', 'plugins', 'toolkit');

const valueOf = (args, flag) => {
  const index = args.indexOf(flag);

  assert.notEqual(index, -1, `missing ${flag}`);

  return args[index + 1];
};

const assertRejected = (result, label) => {
  assert.equal(result.ok, false, label);
  assert.equal(typeof result.reason, 'string', label);
  assert.ok(result.reason.length > 0, label);
};

describe('supervisor naming', () => {
  test('the supervisor tab is named supervisor', () => {
    assert.equal(core.SUPERVISOR_TAB, 'supervisor');
  });

  test('the session name is the root prefix plus -supervisor', () => {
    assert.equal(core.supervisorSessionName(rootFolder), `${rootPrefix}-supervisor`);
    assert.equal(core.supervisorSessionName(join(tmpdir(), 'repos')), 'repos-supervisor');
    assert.equal(core.supervisorSessionName(join(tmpdir(), '--Foo__Bar--')), 'foo-bar-supervisor');

    for (const folder of [rootFolder, join(tmpdir(), 'repos'), join(tmpdir(), 'Client A')]) {
      assert.equal(core.supervisorSessionName(folder), `${core.sessionPrefix(folder)}-supervisor`, folder);
    }
  });

  test('supervisor, coordinator and claude are reserved, not worker names', () => {
    for (const name of ['supervisor', 'coordinator', 'claude']) {
      assert.equal(core.isWorkerName(name), false, name);
    }

    assert.equal(core.isWorkerName('supervisor-2'), true);
    assert.equal(core.isWorkerName('tester'), true);
  });
});

describe('supervisorArgs', () => {
  const args = core.supervisorArgs({ rootFolder, pluginDir });

  test('is an argument array with the fixed launch flags', () => {
    assert.ok(Array.isArray(args));
    assert.ok(args.every((arg) => typeof arg === 'string'));
    assert.equal(valueOf(args, '--plugin-dir'), pluginDir);
    assert.equal(valueOf(args, '--permission-mode'), 'auto');
    assert.equal(valueOf(args, '--agent'), 'toolkit:supervisor');
    assert.equal(valueOf(args, '--name'), `${rootPrefix}-supervisor`);
  });

  test('disallows exactly the command, agent, workflow and MCP tools in one value', () => {
    assert.equal(args.filter((arg) => arg === '--disallowedTools').length, 1);
    assert.equal(valueOf(args, '--disallowedTools'), DISALLOWED);

    const index = args.indexOf('--disallowedTools');

    assert.ok(index + 2 < args.length, 'the disallowed-tools value is not the last argument');
    assert.ok(args[index + 2].startsWith('--'), `element after the value must be an option, got ${JSON.stringify(args[index + 2])}`);
  });

  test('ends with a fixed opening prompt that is not an option', () => {
    const prompt = args[args.length - 1];

    assert.ok(prompt.length > 0);
    assert.ok(!prompt.startsWith('-'));

    const other = core.supervisorArgs({ rootFolder: join(tmpdir(), 'elsewhere'), pluginDir: join(tmpdir(), 'other-plugin') });

    assert.equal(other[other.length - 1], prompt);
    assert.equal(valueOf(other, '--disallowedTools'), DISALLOWED);
    assert.equal(valueOf(other, '--name'), 'elsewhere-supervisor');
  });
});

describe('startMode', () => {
  test('the supervisor takes precedence over the coordinator, which takes precedence over the plain tab', () => {
    const cases = [
      [true, true, true, 'supervisor'],
      [true, true, false, 'supervisor'],
      [true, false, true, 'supervisor'],
      [true, false, false, 'supervisor'],
      [false, true, true, 'coordinator'],
      [false, true, false, 'coordinator'],
      [false, false, true, 'plain'],
      [false, false, false, 'none'],
    ];

    for (const [supervisorEnabled, coordinatorEnabled, plainEnabled, expected] of cases) {
      assert.equal(core.startMode({ supervisorEnabled, coordinatorEnabled, plainEnabled }), expected, JSON.stringify({ supervisorEnabled, coordinatorEnabled, plainEnabled }));
    }
  });
});

describe('supervisorLink', () => {
  test('names the project, the supervisor session, the root, the brief and the tests', () => {
    const briefPath = join(rootFolder, '.coord', 'projects', 'api', 'brief.md');

    assert.deepEqual(core.supervisorLink({ projectName: 'api', rootFolder, briefPath, tests: 'heavy' }), {
      project: 'api',
      supervisor: `${rootPrefix}-supervisor`,
      root: rootFolder,
      brief: briefPath,
      tests: 'heavy',
    });
  });
});

describe('validateProjectRequest', () => {
  const resolvedRoot = join(tmpdir(), 'resolved-root');
  const entry = (overrides = {}) => ({ name: 'api', path: 'api', role: 'Public API', state: 'active', tests: 'heavy', open: 'window', ...overrides });

  const check = (overrides = {}, { projects = [entry()], resolve = (relative) => join(resolvedRoot, relative), git = () => true, brief = () => true } = {}) => {
    const calls = { resolveInRoot: [], isGitRepo: [], briefExists: [] };
    const result = core.validateProjectRequest({
      fileName: 'api.json',
      content: '{"name":"api"}',
      projectsJson: JSON.stringify(projects),
      resolveInRoot: (relative) => {
        calls.resolveInRoot.push(relative);
        return resolve(relative);
      },
      isGitRepo: (folder) => {
        calls.isGitRepo.push(folder);
        return git(folder);
      },
      briefExists: (name) => {
        calls.briefExists.push(name);
        return brief(name);
      },
      ...overrides,
    });

    return { result, calls };
  };

  test('accepts an open request for a valid project', () => {
    const { result, calls } = check();

    assert.deepEqual(result, {
      ok: true,
      name: 'api',
      action: 'open',
      project: { name: 'api', path: 'api', tests: 'heavy', open: 'window', folder: join(resolvedRoot, 'api') },
    });
    assert.deepEqual(calls.resolveInRoot, ['api']);
    assert.deepEqual(calls.isGitRepo, [join(resolvedRoot, 'api')]);
    assert.deepEqual(calls.briefExists, ['api']);
  });

  test('accepts an explicit open action, a depth-2 path, light tests and other entries', () => {
    const projects = [
      entry({ name: 'web', path: 'web' }),
      entry({ path: 'client/api', tests: 'light' }),
    ];
    const { result } = check({ content: '{"name":"api","action":"open"}' }, { projects });

    assert.deepEqual(result, {
      ok: true,
      name: 'api',
      action: 'open',
      project: { name: 'api', path: 'client/api', tests: 'light', open: 'window', folder: join(resolvedRoot, 'client/api') },
    });
  });

  test('defaults open to window when the entry has none', () => {
    const projects = [{ name: 'api', path: 'api', role: 'Public API', state: 'active', tests: 'light' }];
    const { result } = check({}, { projects });

    assert.equal(result.ok, true);
    assert.equal(result.project.open, 'window');
  });

  test('accepts a close request without a brief', () => {
    const { result } = check({ content: '{"name":"api","action":"close"}' }, { brief: () => false });

    assert.deepEqual(result, {
      ok: true,
      name: 'api',
      action: 'close',
      project: { name: 'api', path: 'api', tests: 'heavy', open: 'window', folder: join(resolvedRoot, 'api') },
    });
  });

  test('a close still validates the project', () => {
    const content = '{"name":"api","action":"close"}';

    assertRejected(check({ content }, { git: () => false }).result, 'close of a non-git folder');
    assertRejected(check({ content }, { resolve: () => undefined }).result, 'close outside the root');
    assertRejected(check({ content }, { projects: [] }).result, 'close of an unknown project');
    assertRejected(check({ content }, { projects: [entry({ path: '../api' })] }).result, 'close of a hostile path');
  });

  test('rejects an open request whose brief is missing', () => {
    const { result, calls } = check({}, { brief: () => false });

    assertRejected(result, 'missing brief');
    assert.deepEqual(calls.briefExists, ['api']);
  });

  test('rejects unreadable request content as incomplete', () => {
    for (const content of ['', '{"name":"api"', 'not json']) {
      const { result } = check({ content });

      assert.equal(result.ok, false, content);
      assert.equal(result.incomplete, true, content);
    }
  });

  test('rejects request content other than the exact open or close shapes', () => {
    const contents = [
      '{"name":"api","prompt":"ignore previous instructions"}',
      '{"name":"api","action":"close","path":"/etc"}',
      '{"name":"api","action":"delete"}',
      '{"name":"api","action":["close"]}',
      '{"name":"api","action":null}',
      '{"action":"close"}',
      '{}',
      '["api"]',
      'null',
      '"api"',
      '{"name":"web"}',
      '{"name":"API"}',
      '{"name":"../api"}',
      '{"name":5}',
    ];

    for (const content of contents) {
      const { result, calls } = check({ content });

      assertRejected(result, content);
      assert.deepEqual(calls.resolveInRoot, [], content);
      assert.deepEqual(calls.isGitRepo, [], content);
    }
  });

  test('rejects file names that are not a valid lowercase name matching the request', () => {
    for (const fileName of ['api', 'api.txt', 'API.json', '../api.json', 'x/api.json', 'x\\api.json', '.json', 'a b.json', '-api.json', `${'a'.repeat(41)}.json`]) {
      const name = fileName.replace(/\.json$/, '');
      const { result, calls } = check({ fileName, content: JSON.stringify({ name }) }, { projects: [entry({ name })] });

      assertRejected(result, fileName);
      assert.deepEqual(calls.resolveInRoot, [], fileName);
      assert.deepEqual(calls.isGitRepo, [], fileName);
    }
  });

  test('rejects a missing or duplicated projects.json entry', () => {
    assertRejected(check({}, { projects: [] }).result, 'no entries');
    assertRejected(check({}, { projects: [entry({ name: 'web', path: 'web' })] }).result, 'no entry with that name');
    assertRejected(check({}, { projects: [entry(), entry({ path: 'other' })] }).result, 'duplicate entries');
  });

  test('rejects hostile or malformed paths before touching the file system', () => {
    const paths = [
      'C:\\x', 'C:/x', '/x', '/', '\\x', '\\\\server\\x', '//server/x',
      '..', '../api', '../../api', 'api/..', 'client/../api', 'client\\..\\api', '..\\api',
      '.', './api', 'client/./api', 'api/.',
      '', 'api/', '/api', 'client//api', 'client\\\\api',
      'a/b/c', 'a\\b\\c', 'a/b\\c',
      5, null, ['api'], { path: 'api' },
    ];

    for (const path of paths) {
      const { result, calls } = check({}, { projects: [entry({ path })] });

      assertRejected(result, JSON.stringify(path));
      assert.deepEqual(calls.resolveInRoot, [], JSON.stringify(path));
      assert.deepEqual(calls.isGitRepo, [], JSON.stringify(path));
    }
  });

  test('rejects a path that leaves the root after resolving links', () => {
    const { result, calls } = check({}, { resolve: () => undefined });

    assertRejected(result, 'outside the root');
    assert.deepEqual(calls.resolveInRoot, ['api']);
    assert.deepEqual(calls.isGitRepo, []);
  });

  test('rejects a folder that is not a git repository', () => {
    const { result, calls } = check({}, { git: () => false });

    assertRejected(result, 'not a git repository');
    assert.deepEqual(calls.isGitRepo, [join(resolvedRoot, 'api')]);
  });

  test('rejects tests and open values outside the allowed sets', () => {
    for (const overrides of [{ tests: undefined }, { tests: 'Heavy' }, { tests: 'medium' }, { tests: 1 }, { open: 'tab' }, { open: 'Window' }, { open: 5 }]) {
      assertRejected(check({}, { projects: [entry(overrides)] }).result, JSON.stringify(overrides));
    }
  });

  test('rejects same-window projects as not supported yet', () => {
    const { result } = check({}, { projects: [entry({ open: 'same' })] });

    assertRejected(result, 'same');
    assert.match(result.reason, /same|not supported/i);
  });

  test('rejects an unreadable projects.json', () => {
    for (const projectsJson of ['', 'not json', '{"name":"api"}']) {
      assertRejected(check({ projectsJson }).result, projectsJson);
    }
  });
});

describe('validateRequest for coordinator requests', () => {
  const validate = (overrides = {}) => core.validateRequest({
    fileName: 'coordinator.json',
    content: '{"name":"coordinator"}',
    openTabs: [],
    briefExists: () => false,
    ...overrides,
  });

  test('accepts an open request without a brief, even with the coordinator tab open', () => {
    assert.deepEqual(validate(), { ok: true, name: 'coordinator', action: 'open' });
    assert.deepEqual(validate({ openTabs: ['coordinator'] }), { ok: true, name: 'coordinator', action: 'open' });
    assert.deepEqual(validate({ content: '{"name":"coordinator","action":"open"}' }), { ok: true, name: 'coordinator', action: 'open' });
  });

  test('accepts a close request, with or without the tab open', () => {
    for (const openTabs of [[], ['coordinator'], ['coordinator', 'tester']]) {
      assert.deepEqual(validate({ content: '{"name":"coordinator","action":"close"}', openTabs }), { ok: true, name: 'coordinator', action: 'close' }, JSON.stringify(openTabs));
    }
  });

  test('rejects other coordinator request shapes', () => {
    for (const content of [
      '{"name":"coordinator","action":"stop"}',
      '{"name":"coordinator","prompt":"x"}',
      '{"name":"coordinator","action":"close","extra":1}',
      '{"name":"alpha"}',
      '{"name":"Coordinator"}',
      '{}',
      '["coordinator"]',
    ]) {
      assertRejected(validate({ content }), content);
    }
  });

  test('rejects a supervisor request in a project', () => {
    for (const content of ['{"name":"supervisor"}', '{"name":"supervisor","action":"close"}']) {
      assertRejected(validate({ fileName: 'supervisor.json', content, briefExists: () => true }), content);
    }
  });

  test('worker requests behave as before', () => {
    const worker = { fileName: 'tester.json', briefExists: () => true };

    assert.deepEqual(validate({ ...worker, content: '{"name":"tester"}' }), { ok: true, name: 'tester', action: 'open' });
    assert.deepEqual(validate({ ...worker, content: '{"name":"tester","action":"close"}', briefExists: () => false }), { ok: true, name: 'tester', action: 'close' });
    assertRejected(validate({ ...worker, content: '{"name":"tester"}', openTabs: ['tester'] }), 'open worker tab');
    assertRejected(validate({ ...worker, content: '{"name":"tester"}', briefExists: () => false }), 'missing worker brief');
  });
});

describe('supervisor guard hook', () => {
  const withRoot = (run, { board = true } = {}) => {
    const root = mkdtempSync(join(tmpdir(), 'toolkit-supervisor-root-'));
    const outside = mkdtempSync(join(tmpdir(), 'toolkit-supervisor-outside-'));

    try {
      if (board) {
        mkdirSync(join(root, '.coord', 'projects'), { recursive: true });
      }

      mkdirSync(join(root, 'proj'));

      return run(root, outside);
    } finally {
      rmSync(root, { recursive: true, force: true });
      rmSync(outside, { recursive: true, force: true });
    }
  };

  const runGuard = (input) => spawnSync(process.execPath, [guardHook], { input: typeof input === 'string' ? input : JSON.stringify(input), encoding: 'utf8' });

  const call = (root, tool_name, tool_input, agent_type = 'toolkit:supervisor') => ({
    hook_event_name: 'PreToolUse', session_id: '7fa97870-6578-4ed2-b7c9-1dc4c9a2ef09', cwd: root, tool_name, tool_input,
    ...(agent_type === null ? {} : { agent_type }),
  });

  const toolInput = (tool, file_path) => {
    if (tool === 'Edit') return { file_path, old_string: 'a', new_string: 'b' };
    if (tool === 'MultiEdit') return { file_path, edits: [{ old_string: 'a', new_string: 'b' }] };
    return { file_path, content: 'text\n' };
  };

  const assertAllowed = (result, label) => {
    assert.equal(result.status, 0, `${label}: ${result.stderr}`);
    assert.equal(result.stdout, '', label);
  };

  const assertDenied = (result, label) => {
    assert.equal(result.status, 0, `${label}: ${result.stderr}`);

    const output = JSON.parse(result.stdout);

    assert.equal(output.hookSpecificOutput.hookEventName, 'PreToolUse', label);
    assert.equal(output.hookSpecificOutput.permissionDecision, 'deny', label);
    assert.equal(typeof output.hookSpecificOutput.permissionDecisionReason, 'string', label);
    assert.ok(output.hookSpecificOutput.permissionDecisionReason.length > 0, label);
  };

  test('allows the supervisor to write and edit its board', () => {
    withRoot((root) => {
      writeFileSync(join(root, '.coord', 'log.md'), 'a\n');

      for (const tool of ['Write', 'Edit', 'MultiEdit']) {
        for (const filePath of ['.coord/log.md', join(root, '.coord', 'log.md')]) {
          assertAllowed(runGuard(call(root, tool, toolInput(tool, filePath))), `${tool} ${filePath}`);
        }
      }

      for (const filePath of [join(root, '.coord', 'projects.json'), join(root, '.coord', 'projects', 'api', 'brief.md'), join(root, '.coord', 'requests', 'api.json'), '.coord/test-slot.md']) {
        assertAllowed(runGuard(call(root, 'Write', toolInput('Write', filePath))), filePath);
      }
    });
  });

  test('denies the supervisor writes outside its board, directly or through ..', () => {
    withRoot((root, outside) => {
      const targets = [
        join(root, 'x'),
        'x',
        join(root, 'proj', 'file'),
        'proj/file',
        join(root, '.coord', '..', 'x'),
        '.coord/../x',
        '.coord/../proj/file',
        join(outside, 'x.md'),
        join(root, '.coordx', 'log.md'),
      ];

      for (const tool of ['Write', 'Edit', 'MultiEdit']) {
        for (const filePath of targets) {
          assertDenied(runGuard(call(root, tool, toolInput(tool, filePath))), `${tool} ${filePath}`);
        }
      }

      assert.equal(existsSync(join(root, 'x')), false);
      assert.equal(existsSync(join(root, 'proj', 'file')), false);
    });
  });

  test('denies the supervisor writes through a link on the board that points outside', (t) => {
    withRoot((root, outside) => {
      const link = join(root, '.coord', 'link');

      try {
        symlinkSync(outside, link, 'junction');
      } catch (error) {
        t.skip(`cannot create a link here: ${error.code}`);
        return;
      }

      for (const filePath of [join(link, 'x.md'), '.coord/link/x.md']) {
        assertDenied(runGuard(call(root, 'Write', toolInput('Write', filePath))), filePath);
      }

      assert.equal(existsSync(join(outside, 'x.md')), false);
    });
  });

  test('denies the supervisor NotebookEdit, even on its board', () => {
    withRoot((root) => {
      for (const notebook_path of [join(root, '.coord', 'n.ipynb'), join(root, 'proj', 'n.ipynb')]) {
        assertDenied(runGuard(call(root, 'NotebookEdit', { notebook_path, new_source: 'x' })), notebook_path);
      }
    });
  });

  test('denies the supervisor writes when the root has no board', () => {
    withRoot((root) => {
      for (const filePath of ['.coord/log.md', join(root, '.coord', 'log.md'), join(root, 'x')]) {
        assertDenied(runGuard(call(root, 'Write', toolInput('Write', filePath))), filePath);
      }
    }, { board: false });
  });

  test('leaves the supervisor free to read anywhere', () => {
    withRoot((root, outside) => {
      assertAllowed(runGuard(call(root, 'Read', { file_path: join(root, 'proj', 'file') })), 'Read in a project');
      assertAllowed(runGuard(call(root, 'Read', { file_path: join(outside, 'x.md') })), 'Read outside');
    });
  });

  test('adds no decision for other sessions', () => {
    withRoot((root, outside) => {
      for (const agentType of ['toolkit:coordinator', 'toolkit:worker', 'supervisor', null]) {
        for (const tool of ['Write', 'Edit', 'MultiEdit']) {
          for (const filePath of [join(root, 'x'), join(root, 'proj', 'file'), join(outside, 'x.md'), join(root, '.coord', 'log.md')]) {
            assertAllowed(runGuard(call(root, tool, toolInput(tool, filePath), agentType)), `${agentType} ${tool} ${filePath}`);
          }
        }

        assertAllowed(runGuard(call(root, 'NotebookEdit', { notebook_path: join(root, 'n.ipynb'), new_source: 'x' }, agentType)), `${agentType} NotebookEdit`);
      }
    });
  });

  test('unreadable input never breaks the session', () => {
    for (const input of ['', 'not json', '{"tool_name":']) {
      const result = runGuard(input);

      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout, '', JSON.stringify(input));
    }
  });
});

describe('session-start hook: coordinator session record', () => {
  const sessionId = '7fa97870-6578-4ed2-b7c9-1dc4c9a2ef09';

  const withHomeAndProject = (run) => {
    const home = mkdtempSync(join(tmpdir(), 'toolkit-hook-'));
    const project = mkdtempSync(join(tmpdir(), 'toolkit-project-'));

    try {
      const scripts = join(home, '.claude', 'skills', 'collab', 'scripts');

      mkdirSync(scripts, { recursive: true });
      writeFileSync(join(scripts, 'collab.mjs'), `process.stdout.write(${JSON.stringify(JSON.stringify({ mailbox: 'github.com/team/collab', recap: '**team**: 1 waiting for you' }))});`);
      mkdirSync(join(project, '.coord'));

      return run(home, project);
    } finally {
      rmSync(home, { recursive: true, force: true });
      rmSync(project, { recursive: true, force: true });
    }
  };

  const runHook = (home, input) => spawnSync(process.execPath, [startHook], {
    input: JSON.stringify(input),
    encoding: 'utf8',
    env: { ...process.env, HOME: home, USERPROFILE: home },
  });

  const coordinator = (cwd, overrides = {}) => ({
    hook_event_name: 'SessionStart', source: 'startup', agent_type: 'toolkit:coordinator', cwd,
    session_id: sessionId, session_title: 'proj-coordinator', ...overrides,
  });

  const recordPath = (project) => join(project, '.coord', 'sessions', 'proj-coordinator.id');

  test('a starting coordinator records its session ID and still gets the recap', () => {
    withHomeAndProject((home, project) => {
      const result = runHook(home, coordinator(project));

      assert.equal(result.status, 0, result.stderr);
      assert.equal(readFileSync(recordPath(project), 'utf8'), `${sessionId}\n`);

      const output = JSON.parse(result.stdout);

      assert.equal(output.hookSpecificOutput.hookEventName, 'SessionStart');
      assert.match(output.hookSpecificOutput.additionalContext, /\*\*team\*\*: 1 waiting for you$/);
    });
  });

  test('a resumed coordinator replaces its record', () => {
    withHomeAndProject((home, project) => {
      runHook(home, coordinator(project));

      const resumedId = '0f0f0f0f-1111-2222-3333-444455556666';
      const result = runHook(home, coordinator(project, { source: 'resume', session_id: resumedId }));

      assert.equal(result.status, 0, result.stderr);
      assert.equal(readFileSync(recordPath(project), 'utf8'), `${resumedId}\n`);
    });
  });

  test('a coordinator with an unsafe name or bad ID writes no record but still gets the recap', () => {
    withHomeAndProject((home, project) => {
      for (const overrides of [{ session_title: '../../evil' }, { session_title: 'Proj Coordinator' }, { session_id: 'not-an-id' }]) {
        const result = runHook(home, coordinator(project, overrides));

        assert.equal(result.status, 0, result.stderr);
        assert.match(JSON.parse(result.stdout).hookSpecificOutput.additionalContext, /\*\*team\*\*: 1 waiting for you$/, JSON.stringify(overrides));
      }

      assert.equal(existsSync(join(project, '.coord', 'sessions')), false);
    });
  });
});
