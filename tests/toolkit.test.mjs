import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const root = fileURLToPath(new URL('..', import.meta.url));
const pluginRoot = join(root, 'plugins', 'toolkit');

const readJson = (...segments) => JSON.parse(readFileSync(join(root, ...segments), 'utf8'));
const readAgent = (name) => readFileSync(join(pluginRoot, 'agents', `${name}.md`), 'utf8');
const frontmatter = (text) => /^---\n([\s\S]*?)\n---\n/.exec(text)[1];

test('marketplace lists the toolkit plugin from inside the repository', () => {
  const marketplace = readJson('.claude-plugin', 'marketplace.json');

  assert.equal(marketplace.name, 'claude-toolkit');
  assert.ok(marketplace.owner?.name);
  assert.deepEqual(
    marketplace.plugins.map(({ name, source }) => ({ name, source })),
    [{ name: 'toolkit', source: './plugins/toolkit' }],
  );
});

test('plugin manifest is named toolkit and declares no version', () => {
  const plugin = readJson('plugins', 'toolkit', '.claude-plugin', 'plugin.json');

  assert.equal(plugin.name, 'toolkit');
  assert.equal(Object.hasOwn(plugin, 'version'), false);
});

test('the plugin ships exactly the coordinator, supervisor and worker agents, the start-up hook and the supervisor guard', () => {
  assert.deepEqual(readdirSync(pluginRoot).sort(), ['.claude-plugin', 'agents', 'hooks']);
  assert.deepEqual(readdirSync(join(pluginRoot, 'agents')).sort(), ['coordinator.md', 'supervisor.md', 'worker.md']);
  assert.deepEqual(readdirSync(join(pluginRoot, 'hooks')).sort(), ['hooks.json', 'session-start.mjs', 'supervisor-guard.mjs']);
});

test('agent definitions are named after their files and carry a description', () => {
  for (const name of ['coordinator', 'supervisor', 'worker']) {
    const fields = frontmatter(readAgent(name));

    assert.match(fields, new RegExp(`^name: ${name}$`, 'm'));
    assert.match(fields, /^description: \S/m);
  }
});

test('both agents describe the same board paths', () => {
  for (const name of ['coordinator', 'worker']) {
    const prompt = readAgent(name);

    for (const boardPath of ['team.json', 'requests/', 'sessions/', 'log.md', 'brief.md', 'status.md', 'test-slot.md', '<prefix>-coordinator']) {
      assert.ok(prompt.includes(boardPath), `${name} mentions ${boardPath}`);
    }
  }
});

test('every agent ends every turn with the status line the session view reads', () => {
  for (const name of ['coordinator', 'supervisor', 'worker'])
    assert.match(readAgent(name), /End every turn with a final line on its own: `STATUS: QUESTION` when you need the developer's answer or decision, `STATUS: DONE` otherwise\./, name);
});

test('the coordinator owns the collab pull through the collab skill and writes no items', () => {
  const coordinator = readAgent('coordinator');

  assert.ok(coordinator.includes('node ~/.claude/skills/collab/scripts/collab.mjs --collab pull --repository <project root>'));
  assert.match(coordinator, /outside the sandbox when the developer gives you a new goal, and relay/);
  assert.match(coordinator, /do not run the collab pull for it\./);
  assert.match(coordinator, /You write nothing to the collab store yourself/);
  assert.doesNotMatch(coordinator, /complete-change\.mjs/);
});

test('the coordinator sets up, aligns, arbitrates the test slot and closes workers without relaying', () => {
  const coordinator = readAgent('coordinator');

  assert.match(coordinator, /The developer talks to each worker directly in its own tab; you do not relay between them\./);
  assert.match(coordinator, /point them to the worker's tab/);
  assert.match(coordinator, /^- `test-slot\.md`: .*`Holder: <name> \| none`, `Since: <ISO time> \| -` and `Queue: <name>, <name> \| none`/m);
  for (const rule of ['**Request, slot free**', '**Request, slot held**', '**Release**', '**Holder gone**'])
    assert.ok(coordinator.includes(rule), rule);
  assert.match(coordinator, /Queue first come first served\. Ask the developer only to set the order/);
});

test('the worker talks to the developer and messages the coordinator only for done, cross-area, scope and the test slot', () => {
  const worker = readAgent('worker');
  const messages = /## Messages to the coordinator\n([\s\S]*?)\n\nNothing else/.exec(worker)[1];

  assert.match(worker, /The developer is your primary contact/);
  assert.deepEqual([...messages.matchAll(/^- \*\*([^*]+)\*\*:/gm)].map((match) => match[1]), ['Done', 'Cross-area', 'Scope change', 'Test slot']);
  assert.match(worker, /Set `State: done` only when the task is complete and its commit has been made with the developer's approval\./);
});

test('the worker asks for the test slot before validating and releases it when the run ends', () => {
  const worker = readAgent('worker');

  assert.match(worker, /SDD `complete-change\.mjs --check` or completion/);
  assert.match(worker, /SDD `--snapshot`, `--template` and `--confirm`, and linting or formatting a single file are not validation runs/);
  assert.match(worker, /Run nothing that counts as validation until the coordinator's grant arrives\./);
  assert.match(worker, /As soon as the run ends, passed, failed or abandoned, send the coordinator a message releasing the slot/);
  assert.match(worker, /Never run validation without the grant/);
  assert.match(worker, /end your turn with the final line `STATUS: WAITING` instead of `STATUS: DONE`/);
});

test('briefs carry every handoff assignment field, the collab item included', () => {
  const coordinator = readAgent('coordinator');

  for (const heading of ['Objective', 'Collab item', 'Starting state', 'Owns', 'Context', 'Done already', 'Expected output', 'Stop and ask'])
    assert.ok(coordinator.includes(`- **${heading}**:`), heading);
});

test('workers skip the first-turn pull and own the collab item of their brief', () => {
  const worker = readAgent('worker');

  assert.match(worker, /skip the first-turn pull and do not relay a recap/);
  assert.match(worker, /claim it before editing/);
  assert.match(worker, /pass it as `collabItem` to SDD completion/);
  assert.match(worker, /record `fixed` or `done` with the commit/);
});

test('the worker status carries the handoff return fields', () => {
  const worker = readAgent('worker');

  for (const field of ['State:', 'Summary:', 'Checks:', 'Open:', 'Next:'])
    assert.match(worker, new RegExp(`^${field} `, 'm'), field);
});

test('the coordinator writes requests in the exact shape the extension accepts', () => {
  assert.match(readAgent('coordinator'), /^- `requests\/<name>\.json`: .*containing exactly `\{ "name": "<name>" \}`/m);
  assert.match(readAgent('coordinator'), /^- `requests\/<name>\.json`: .*containing exactly `\{ "name": "<name>", "action": "close" \}`/m);
});

test('the coordinator parks queued workers and resumes them with the slot', () => {
  const coordinator = readAgent('coordinator');

  assert.match(coordinator, /^- `team\.json`: .*"state": "active" \| "parked" \| "done"/m);
  assert.match(coordinator, /set its state to `parked` in `team\.json` and write `requests\/<name>\.json` containing exactly `\{ "name": "<name>", "action": "park" \}`/);
  assert.match(coordinator, /Do not message it its place: a message starts a new turn and cancels the park\./);
  assert.match(coordinator, /write `requests\/<name>\.json` containing exactly `\{ "name": "<name>", "action": "grant" \}`/);
  assert.match(coordinator, /a parked worker waiting in `Queue` is never gone/);
});

test('the worker waits for the slot only when nothing else is left and checks the slot when resumed', () => {
  const worker = readAgent('worker');

  assert.match(worker, /End that turn only when waiting for the slot is all that is left/);
  assert.match(worker, /check that `\.coord\/test-slot\.md` names you as `Holder`/);
});

test('the coordinator closes a done worker without asking and reopens it on a still-active note', () => {
  const coordinator = readAgent('coordinator');

  assert.match(coordinator, /set its state to `done` in `team\.json`, write `requests\/<name>\.json` containing exactly `\{ "name": "<name>", "action": "close" \}`/);
  assert.match(coordinator, /Do not ask the developer before closing/);
  assert.match(coordinator, /saying the worker is still active, set it back to `active` in `team\.json`/);
});

test('the request shapes in the coordinator prompt are the ones the extension accepts', () => {
  const core = createRequire(import.meta.url)('../vscode/core.js');
  const shapes = [...new Set([...readAgent('coordinator').matchAll(/containing exactly `(\{[^`]*\})`/g)].map((match) => match[1]))].map((shape) => shape.replaceAll('<name>', 'tester'));

  assert.equal(shapes.length, 4);
  for (const content of shapes)
    assert.equal(core.validateRequest({ fileName: 'tester.json', content, openTabs: [], briefExists: () => true, sessionRecorded: () => true }).ok, true, content);
});

test('the extension adds only native, labelled VS Code UI: commands, settings and a tree view, no webview', () => {
  const extension = readJson('vscode', 'package.json');
  const { commands, configuration, views, viewsContainers, keybindings } = extension.contributes;

  assert.deepEqual(Object.keys(extension.contributes).sort(), ['commands', 'configuration', 'keybindings', 'menus', 'views', 'viewsContainers']);
  assert.deepEqual(commands.map((command) => command.title), [
    'Toolkit: Enable coordinator in this folder',
    'Toolkit: Open supervisor',
    'Toolkit: Start coordinator',
    'Toolkit: Open Claude here on startup',
    'Toolkit: Stop opening Claude here',
    'Toolkit: Show session tab',
    'Toolkit: New chat',
    'Toolkit: Hide session until its next event',
    'Toolkit: Show session again',
    'Toolkit: Reset session order',
    'Toolkit: Show the session waiting longest',
    'Toolkit: Next waiting session',
    'Toolkit: Move up',
    'Toolkit: Move down',
  ]);
  assert.deepEqual(viewsContainers, { activitybar: [{ id: 'claudeToolkit', title: 'Claude sessions', icon: 'media/sessions.svg' }] });
  assert.deepEqual(views, { claudeToolkit: [{ id: 'claudeToolkit.sessions', name: 'Claude sessions' }] });
  assert.ok(readFileSync(join(root, 'vscode', 'media', 'sessions.svg'), 'utf8').startsWith('<svg'));
  assert.deepEqual(keybindings, [{ command: 'claudeToolkit.nextWaiting', key: 'ctrl+alt+n', mac: 'cmd+alt+n' }]);
  assert.deepEqual(configuration.properties['claudeToolkit.workerLayout'].enum, ['beside', 'tabs']);
  assert.equal(configuration.properties['claudeToolkit.workerLayout'].default, 'beside');
  assert.equal(configuration.properties['claudeToolkit.parkQueuedWorkers'].type, 'boolean');
  assert.equal(configuration.properties['claudeToolkit.parkQueuedWorkers'].default, true);

  for (const source of ['extension.js', 'sessions-view.js'])
    assert.doesNotMatch(readFileSync(join(root, 'vscode', source), 'utf8'), /createWebview|registerWebview/, source);

  for (const [key, setting] of Object.entries(configuration.properties)) {
    assert.match(setting.description, /\S{3}/, key);
    assert.equal(setting.scope, 'machine', `${key} cannot be overridden by a workspace`);
  }
});

test('New chat is offered only on project groups of the sessions view and not in the command palette', () => {
  const { menus } = readJson('vscode', 'package.json').contributes;

  assert.deepEqual(menus['view/item/context'].filter((entry) => entry.command === 'claudeToolkit.newChat'), [
    { command: 'claudeToolkit.newChat', when: 'view == claudeToolkit.sessions && viewItem == project', group: 'chat@1' },
  ]);
  assert.deepEqual(menus.commandPalette.filter((entry) => entry.command === 'claudeToolkit.newChat'), [{ command: 'claudeToolkit.newChat', when: 'false' }]);
});

test('the start-up hook runs when a session starts or resumes', () => {
  const hooks = readJson('plugins', 'toolkit', 'hooks', 'hooks.json').hooks;

  assert.deepEqual(Object.keys(hooks), ['SessionStart', 'PreToolUse']);
  assert.equal(hooks.SessionStart.length, 1);
  assert.equal(hooks.SessionStart[0].matcher, 'startup|resume');
  assert.equal(hooks.SessionStart[0].hooks[0].command, 'node "${CLAUDE_PLUGIN_ROOT}/hooks/session-start.mjs"');
});

test('the supervisor guard runs before every write tool and nothing else', () => {
  const { PreToolUse } = readJson('plugins', 'toolkit', 'hooks', 'hooks.json').hooks;

  assert.equal(PreToolUse.length, 1);
  assert.equal(PreToolUse[0].matcher, 'Write|Edit|MultiEdit|NotebookEdit');
  assert.deepEqual(PreToolUse[0].hooks.map(({ type, command }) => ({ type, command })), [{ type: 'command', command: 'node "${CLAUDE_PLUGIN_ROOT}/hooks/supervisor-guard.mjs"' }]);
});

test('the supervisor allows only reading, its board writes and messages, and its launch removes commands, agents and MCP', () => {
  const core = createRequire(import.meta.url)('../vscode/core.js');
  const args = core.supervisorArgs({ rootFolder: join(root, 'repos'), pluginDir: pluginRoot });

  assert.match(frontmatter(readAgent('supervisor')), /^tools: Read, Grep, Glob, Write, Edit, ListAgents, SendMessage, ToolSearch$/m);
  assert.equal(args[args.indexOf('--disallowedTools') + 1], 'Bash,PowerShell,NotebookEdit,Agent,Workflow,mcp__*');
  assert.equal(args[args.indexOf('--agent') + 1], 'toolkit:supervisor');
});

test('the supervisor describes its board, and the coordinator the supervisor link', () => {
  const supervisor = readAgent('supervisor');
  const coordinator = readAgent('coordinator');

  for (const boardPath of ['projects.json', 'projects/<name>/brief.md', 'requests/<name>.json', 'test-slot.md', 'log.md', 'supervisor.json', '<project prefix>-coordinator'])
    assert.ok(supervisor.includes(boardPath), boardPath);
  for (const field of ['"name"', '"path"', '"role"', '"state"', '"tests": "heavy" | "light"', '"open": "window" | "same"'])
    assert.ok(supervisor.includes(field), field);
  assert.match(supervisor, /You talk only to coordinators, never to workers\./);
  assert.match(coordinator, /When `\.coord\/supervisor\.json` exists, a supervisor opened this project/);
  assert.match(coordinator, /until its grant arrives, treat the slot as held: queue and park the requesting worker/);
  assert.match(coordinator, /the close is refused while `team\.json` has an active or parked worker/);
  assert.match(coordinator, /\*\*Heavy project\*\*: when `\.coord\/supervisor\.json` says `"tests": "heavy"`/);
});

test('the request shapes in the supervisor prompt are the ones the extension accepts', () => {
  const core = createRequire(import.meta.url)('../vscode/core.js');
  const shapes = [...new Set([...readAgent('supervisor').matchAll(/containing exactly `(\{[^`]*\})`/g)].map((match) => match[1]))].map((shape) => shape.replaceAll('<name>', 'api'));
  const projectsJson = JSON.stringify([{ name: 'api', path: 'api', role: 'API', state: 'active', tests: 'light', open: 'window' }]);

  assert.equal(shapes.length, 3);
  for (const content of shapes)
    assert.equal(core.validateProjectRequest({ fileName: 'api.json', content, projectsJson, resolveInRoot: (relativePath) => join(root, relativePath), isGitRepo: () => true, briefExists: () => true, noteExists: () => true }).ok, true, content);
  assert.match(readAgent('supervisor'), /"Toolkit: Open supervisor"/);
});

test('the toolkit version is semver and has the newest changelog entry', () => {
  const { version } = readJson('vscode', 'package.json');
  const changelog = readFileSync(join(root, 'vscode', 'CHANGELOG.md'), 'utf8');
  const newest = /^## (\S+) - \d{4}-\d{2}-\d{2}$/m.exec(changelog);

  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.equal(newest?.[1], version);
  assert.equal(readJson('plugins', 'toolkit', '.claude-plugin', 'plugin.json').version, undefined);
});
