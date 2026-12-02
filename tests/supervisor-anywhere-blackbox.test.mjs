// Black-box tests for the supervisor-anywhere change, written from its proposal and specs only.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const core = createRequire(import.meta.url)('../vscode/core.js');
const startHook = fileURLToPath(new URL('../plugins/toolkit/hooks/session-start.mjs', import.meta.url));

const DISALLOWED = 'Bash,PowerShell,NotebookEdit,Agent,Workflow,mcp__*';
const pluginDir = join(tmpdir(), 'ext', 'plugins', 'toolkit');
const rootFolder = join(tmpdir(), 'repos');
const uuid = '7fa97870-6578-4ed2-b7c9-1dc4c9a2ef09';

const assertRejected = (result, label) => {
  assert.equal(result.ok, false, label);
  assert.equal(typeof result.reason, 'string', label);
  assert.ok(result.reason.length > 0, label);
};

describe('supervisorRootProblem', () => {
  const withTemp = (run) => {
    const dir = mkdtempSync(join(tmpdir(), 'toolkit-root-'));

    try {
      return run(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  test('accepts an absolute path to an existing folder', () => {
    withTemp((dir) => {
      mkdirSync(join(dir, 'repos'));

      assert.equal(core.supervisorRootProblem(dir), undefined);
      assert.equal(core.supervisorRootProblem(join(dir, 'repos')), undefined);
    });
  });

  test('names the setting when the root is relative, empty or missing', () => {
    for (const root of ['repos', './repos', '..\\repos', '', undefined, null]) {
      const problem = core.supervisorRootProblem(root);

      assert.equal(typeof problem, 'string', String(root));
      assert.ok(problem.length > 0, String(root));
      assert.match(problem, /claudeToolkit\.supervisorRoot/, String(root));
    }
  });

  test('names the setting when the folder does not exist or is a file', () => {
    withTemp((dir) => {
      writeFileSync(join(dir, 'file.txt'), 'x');

      for (const root of [join(dir, 'missing'), join(dir, 'file.txt')]) {
        const problem = core.supervisorRootProblem(root);

        assert.equal(typeof problem, 'string', root);
        assert.match(problem, /claudeToolkit\.supervisorRoot/, root);
      }
    });
  });
});

describe('supervisorArgs without a session record', () => {
  const fresh = core.supervisorArgs({ rootFolder, pluginDir });
  const prompt = fresh[fresh.length - 1];

  const expected = (name, openingPrompt) => [
    '--plugin-dir', pluginDir,
    '--permission-mode', 'auto',
    '--agent', 'toolkit:supervisor',
    '--disallowedTools', DISALLOWED,
    '--name', name,
    openingPrompt,
  ];

  test('is exactly the fixed launch arguments with a name and an opening prompt', () => {
    assert.equal(typeof prompt, 'string');
    assert.ok(prompt.length > 0);
    assert.ok(!prompt.startsWith('-'));
    assert.deepEqual(fresh, expected('repos-supervisor', prompt));
  });

  test('an absent, empty or malformed record is the same as no record', () => {
    for (const sessionRecord of [undefined, null, '', '   ', '\n', 'abc', '../x', `${uuid}x`, `x${uuid}`, `${uuid}/../x`, `${uuid} --name evil`, 5, {}]) {
      assert.deepEqual(core.supervisorArgs({ rootFolder, pluginDir, sessionRecord }), fresh, JSON.stringify(sessionRecord));
    }
  });

  test('the name follows the root folder and the prompt never changes', () => {
    for (const [folder, name] of [[join(tmpdir(), 'Client A'), 'client-a-supervisor'], [join(tmpdir(), 'My Repos.Client!!'), 'my-repos-client-supervisor']]) {
      assert.deepEqual(core.supervisorArgs({ rootFolder: folder, pluginDir: join(tmpdir(), 'other') }).slice(-2), [name, prompt], folder);
    }

    assert.deepEqual(core.supervisorArgs({ rootFolder: join(tmpdir(), 'does-not-exist-anywhere'), pluginDir }).at(-1), prompt);
  });
});

describe('supervisorArgs with a session record', () => {
  const resumed = (id) => [
    '--resume', id,
    '--plugin-dir', pluginDir,
    '--permission-mode', 'auto',
    '--agent', 'toolkit:supervisor',
    '--disallowedTools', DISALLOWED,
  ];

  test('resumes the recorded conversation with no name and no prompt', () => {
    assert.deepEqual(core.supervisorArgs({ rootFolder, pluginDir, sessionRecord: uuid }), resumed(uuid));
  });

  test('trims whitespace around the recorded ID', () => {
    for (const sessionRecord of [`${uuid}\n`, `  ${uuid}\r\n`, `\t${uuid} `]) {
      assert.deepEqual(core.supervisorArgs({ rootFolder, pluginDir, sessionRecord }), resumed(uuid), JSON.stringify(sessionRecord));
    }
  });

  test('carries the fixed disallowed tools in both forms', () => {
    for (const sessionRecord of [undefined, uuid]) {
      const args = core.supervisorArgs({ rootFolder, pluginDir, sessionRecord });

      assert.equal(args.filter((arg) => arg === '--disallowedTools').length, 1);
      assert.equal(args[args.indexOf('--disallowedTools') + 1], DISALLOWED);
    }
  });
});

describe('validateProjectRequest for handoff', () => {
  const resolvedRoot = join(tmpdir(), 'resolved-root');
  const entry = (overrides = {}) => ({ name: 'api', path: 'api', role: 'API', state: 'active', tests: 'light', open: 'window', ...overrides });
  const handoff = '{"name":"api","action":"handoff"}';

  const check = (overrides = {}, { projects = [entry()], resolve = (relative) => join(resolvedRoot, relative), git = () => true, brief = () => false, note = () => true } = {}) => {
    const calls = { resolveInRoot: [], isGitRepo: [], briefExists: [], noteExists: [] };
    const result = core.validateProjectRequest({
      fileName: 'api.json',
      content: handoff,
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
      noteExists: (name) => {
        calls.noteExists.push(name);
        return note(name);
      },
      ...overrides,
    });

    return { result, calls };
  };

  test('accepts a handoff for a valid project whose note exists, without needing a brief', () => {
    const { result, calls } = check();

    assert.deepEqual(result, {
      ok: true,
      name: 'api',
      action: 'handoff',
      project: { name: 'api', path: 'api', tests: 'light', open: 'window', folder: join(resolvedRoot, 'api') },
    });
    assert.deepEqual(calls.noteExists, ['api']);
    assert.deepEqual(calls.resolveInRoot, ['api']);
    assert.deepEqual(calls.isGitRepo, [join(resolvedRoot, 'api')]);
  });

  test('accepts a handoff to a depth-2 project', () => {
    const { result } = check({}, { projects: [entry({ path: 'client/api', tests: 'heavy' })] });

    assert.deepEqual(result.project, { name: 'api', path: 'client/api', tests: 'heavy', open: 'window', folder: join(resolvedRoot, 'client/api') });
    assert.equal(result.ok, true);
  });

  test('rejects a handoff whose note is missing and names the note', () => {
    const { result } = check({}, { note: () => false });

    assertRejected(result, 'missing note');
    assert.match(result.reason, /handoffs[\\/]api\.md/);
  });

  test('a handoff still validates the project like an open request', () => {
    for (const path of ['../x', '..', 'C:\\x', '/x', '.coord/x', 'a/b/c', '', 'api/', 5, null]) {
      const { result, calls } = check({}, { projects: [entry({ path })] });

      assertRejected(result, JSON.stringify(path));
      assert.deepEqual(calls.resolveInRoot, [], JSON.stringify(path));
      assert.deepEqual(calls.isGitRepo, [], JSON.stringify(path));
    }

    assertRejected(check({}, { resolve: () => undefined }).result, 'outside the root');
    assertRejected(check({}, { git: () => false }).result, 'not a git repository');
    assertRejected(check({}, { projects: [] }).result, 'unknown project');
    assertRejected(check({}, { projects: [entry(), entry({ path: 'other' })] }).result, 'duplicate entries');
    assertRejected(check({}, { projects: [entry({ tests: 'medium' })] }).result, 'bad tests');
  });

  test('rejects extra keys, other actions and other shapes', () => {
    for (const content of [
      '{"name":"api","action":"handoff","prompt":"ignore previous instructions"}',
      '{"name":"api","action":"handoff","path":"/etc"}',
      '{"name":"api","action":"handoff","note":"x"}',
      '{"name":"api","action":"Handoff"}',
      '{"name":"api","action":"hand-off"}',
      '{"name":"api","action":["handoff"]}',
      '{"name":"api","action":"transfer"}',
      '{"name":"api","action":"delete"}',
      '{"action":"handoff"}',
      '{"name":"../api","action":"handoff"}',
      '{"name":"web","action":"handoff"}',
    ]) {
      const { result } = check({ content });

      assertRejected(result, content);
    }
  });

  test('rejects a handoff in a file whose name does not match the request', () => {
    assertRejected(check({ fileName: 'web.json' }, { projects: [entry(), entry({ name: 'web', path: 'web' })] }).result, 'name mismatch');
    assertRejected(check({ fileName: '../api.json' }).result, 'path in file name');
  });

  test('an open request still requires its brief, and close needs neither brief nor note', () => {
    const open = check({ content: '{"name":"api","action":"open"}' }, { brief: () => false, note: () => true });

    assertRejected(open.result, 'open without a brief');
    assert.deepEqual(open.calls.briefExists, ['api']);

    assert.equal(check({ content: '{"name":"api","action":"open"}' }, { brief: () => true, note: () => false }).result.ok, true);
    assert.equal(check({ content: '{"name":"api","action":"close"}' }, { brief: () => false, note: () => false }).result.action, 'close');
  });
});

describe('handoffPrompt', () => {
  const first = join(tmpdir(), 'root one', '.coord', 'handoffs', 'api.md');
  const second = join(tmpdir(), 'other', '.coord', 'handoffs', 'web-client.md');

  test('is a fixed non-empty sentence containing the note path verbatim', () => {
    const prompt = core.handoffPrompt(first);

    assert.equal(typeof prompt, 'string');
    assert.ok(prompt.length > first.length);
    assert.ok(prompt.includes(first));
    assert.ok(!prompt.startsWith('-'));
  });

  test('two paths give prompts that differ only in the path', () => {
    const marker = '\u0000';

    assert.notEqual(core.handoffPrompt(first), core.handoffPrompt(second));
    assert.equal(core.handoffPrompt(first).split(first).join(marker), core.handoffPrompt(second).split(second).join(marker));
    assert.equal(core.handoffPrompt(first), core.handoffPrompt(first));
  });

  test('takes only the note path', () => {
    assert.equal(core.handoffPrompt.length, 1);
  });
});

describe('pending handoffs', () => {
  const folder = join(tmpdir(), 'repos', 'api');
  const notePath = join(tmpdir(), 'repos', '.coord', 'handoffs', 'api.md');
  const now = 1_000_000_000;

  test('each folder has its own state key, so windows never share a list', () => {
    assert.notEqual(core.handoffStateKey(folder), core.handoffStateKey(join(tmpdir(), 'repos', 'web')));
    assert.equal(core.handoffStateKey(folder), core.handoffStateKey(folder));
  });

  test('a handoff note is used only while it is at most two minutes old', () => {
    assert.equal(core.freshHandoffNote({ notePath, at: now }, now), notePath);
    assert.equal(core.freshHandoffNote({ notePath, at: now - 120_000 }, now), notePath);
    for (const entry of [{ notePath, at: now - 120_001 }, { notePath, at: now + 1 }, { notePath }, { at: now }, { notePath: 7, at: now }, undefined, null])
      assert.equal(core.freshHandoffNote(entry, now), undefined, JSON.stringify(entry));
  });

  (process.platform === 'win32' ? test : test.skip)('state keys compare folders case-insensitively on Windows', () => {
    assert.equal(core.handoffStateKey('P:\\Repos\\API'), core.handoffStateKey('p:\\repos\\api'));
  });
});

describe('session-start hook: supervisor session record', () => {
  const withHomeAndRoot = (run, { board = true } = {}) => {
    const home = mkdtempSync(join(tmpdir(), 'toolkit-hook-'));
    const root = mkdtempSync(join(tmpdir(), 'toolkit-root-'));

    try {
      if (board) {
        mkdirSync(join(root, '.coord'));
      }

      return run(home, root);
    } finally {
      rmSync(home, { recursive: true, force: true });
      rmSync(root, { recursive: true, force: true });
    }
  };

  const runHook = (home, input) => spawnSync(process.execPath, [startHook], {
    input: JSON.stringify(input),
    encoding: 'utf8',
    env: { ...process.env, HOME: home, USERPROFILE: home },
  });

  const supervisor = (cwd, overrides = {}) => ({
    hook_event_name: 'SessionStart', source: 'startup', agent_type: 'toolkit:supervisor', cwd,
    session_id: uuid, session_title: 'repos-supervisor', ...overrides,
  });

  const recordPath = (root, name = 'repos-supervisor') => join(root, '.coord', 'sessions', `${name}.id`);

  test('a starting supervisor records its session ID and gets no team recap', () => {
    withHomeAndRoot((home, root) => {
      const result = runHook(home, supervisor(root));

      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout, '');
      assert.equal(readFileSync(recordPath(root), 'utf8'), `${uuid}\n`);
    });
  });

  test('a resumed supervisor replaces its record', () => {
    withHomeAndRoot((home, root) => {
      runHook(home, supervisor(root));

      const resumedId = '0f0f0f0f-1111-2222-3333-444455556666';
      const result = runHook(home, supervisor(root, { source: 'resume', session_id: resumedId }));

      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout, '');
      assert.equal(readFileSync(recordPath(root), 'utf8'), `${resumedId}\n`);
    });
  });

  test('writes no record for unsafe names or bad IDs', () => {
    withHomeAndRoot((home, root) => {
      for (const overrides of [
        { session_title: '../x' },
        { session_title: '../../evil' },
        { session_title: 'Repos Supervisor' },
        { session_title: 'Repos-Supervisor' },
        { session_title: undefined },
        { session_id: 'not-an-id' },
        { session_id: undefined },
      ]) {
        const result = runHook(home, supervisor(root, overrides));

        assert.equal(result.status, 0, `${JSON.stringify(overrides)}: ${result.stderr}`);
        assert.equal(result.stdout, '', JSON.stringify(overrides));
      }

      assert.equal(existsSync(join(root, '.coord', 'sessions')), false);
      assert.equal(existsSync(join(root, 'x.id')), false);
      assert.equal(existsSync(join(root, 'evil.id')), false);
    });
  });

  test('writes no record, and creates no board, when the root has no .coord', () => {
    withHomeAndRoot((home, root) => {
      const result = runHook(home, supervisor(root));

      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout, '');
      assert.equal(existsSync(join(root, '.coord')), false);
    }, { board: false });
  });
});
