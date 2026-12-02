import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import core from '../vscode/core.js';
import status from '../vscode/status-core.js';

const projectFolder = join('P:', 'repos', 'Rehlko', 'rehlko-portal');
const otherFolder = join('P:', 'repos', 'Rehlko', 'backoffices');
const pluginDir = join('P:', 'clone', 'plugins', 'toolkit');
const uuid = '0f8fad5b-d9cb-469f-a165-70867728950e';
const otherUuid = '1a2b3c4d-1111-4222-8333-444455556666';

const hostileNames = [
  '../tester', '..', '.', 'a/b', 'a\\b', 'tester"', "tester'", 'tester name', 'tester;rm', 'tester&&x', 'tester|x',
  '$(whoami)', '`x`', 'Tester', 'TESTER', '-tester', 'tester_x', '', 'tester\n', 'tés',
  'coordinator', 'claude', 'claude-2', 'claude-123', 'x'.repeat(41),
];

const validate = (overrides) => core.validateRequest({
  fileName: 'tester.json',
  content: JSON.stringify({ name: 'tester', action: 'park' }),
  openTabs: ['coordinator', 'tester'],
  briefExists: () => true,
  sessionRecorded: () => true,
  parkingEnabled: true,
  ...overrides,
});

const request = (name, action, overrides) => validate({
  fileName: `${name}.json`,
  content: JSON.stringify({ name, action }),
  ...overrides,
});

const assertRejected = (result, label) => {
  assert.equal(result.ok, false, label);
  assert.equal(typeof result.reason, 'string', label);
  assert.notEqual(result.reason.trim(), '', label);
};

describe('park requests: validateRequest', () => {
  test('a park request for an open worker is accepted with its name and action', () => {
    const result = request('tester', 'park');

    assert.equal(result.ok, true);
    assert.equal(result.name, 'tester');
    assert.equal(result.action, 'park');
  });

  test('a park request needs neither a brief, a recorded session nor an open tab', () => {
    const result = request('tester', 'park', {
      openTabs: ['coordinator'],
      briefExists: () => false,
      sessionRecorded: () => false,
    });

    assert.equal(result.ok, true);
    assert.equal(result.name, 'tester');
    assert.equal(result.action, 'park');
  });

  test('a park request is accepted when parkingEnabled is true or not given', () => {
    assert.equal(request('tester', 'park', { parkingEnabled: true }).ok, true);
    assert.equal(request('tester', 'park', { parkingEnabled: undefined }).ok, true);
  });

  test('a 40-character worker name parks, a 41-character one does not', () => {
    assert.equal(request('a'.repeat(40), 'park').ok, true);
    assertRejected(request('a'.repeat(41), 'park'));
  });

  test('parking switched off rejects every park request with a note saying parking is off', () => {
    for (const name of ['tester', 'api', 'a1']) {
      const result = request(name, 'park', { parkingEnabled: false });

      assertRejected(result, name);
      assert.match(result.reason, /\boff\b/i, name);
      assert.match(result.reason, /park/i, name);
    }
  });

  test('switching parking off changes nothing for open, close and grant', () => {
    assert.equal(request('tester', 'open', { parkingEnabled: false, openTabs: ['coordinator'] }).ok, true);
    assert.equal(request('tester', 'close', { parkingEnabled: false }).ok, true);
    assert.equal(request('tester', 'grant', { parkingEnabled: false, openTabs: ['coordinator'] }).ok, true);
  });

  test('open and close keep their action and name', () => {
    const open = request('tester', 'open', { openTabs: ['coordinator'] });
    const close = request('tester', 'close');

    assert.deepEqual([open.ok, open.name, open.action], [true, 'tester', 'open']);
    assert.deepEqual([close.ok, close.name, close.action], [true, 'tester', 'close']);
  });

  test('a plain name-only request is still accepted', () => {
    const result = validate({ content: JSON.stringify({ name: 'tester' }), openTabs: ['coordinator'] });

    assert.equal(result.ok, true);
    assert.equal(result.name, 'tester');
  });

  test('hostile or reserved worker names are rejected for park and grant, in the file name and the content', () => {
    for (const action of ['park', 'grant']) {
      for (const name of hostileNames) {
        assertRejected(request(name, action, { openTabs: ['coordinator'] }), `${action} ${JSON.stringify(name)}`);
      }
    }
  });

  test('a hostile file name is rejected even when the content names a valid worker', () => {
    for (const action of ['park', 'grant']) {
      for (const fileName of ['../tester.json', 'sub/tester.json', 'sub\\tester.json', 'TESTER.json', 'tester', 'tester.json.json', '.json']) {
        assertRejected(validate({
          fileName,
          content: JSON.stringify({ name: 'tester', action }),
          openTabs: ['coordinator'],
        }), `${action} ${fileName}`);
      }
    }
  });

  test('a name that differs from the file name is rejected for park and grant', () => {
    for (const action of ['park', 'grant']) {
      assertRejected(validate({ fileName: 'tester.json', content: JSON.stringify({ name: 'other', action }), openTabs: ['coordinator'] }), action);
      assertRejected(validate({ fileName: 'other.json', content: JSON.stringify({ name: 'tester', action }), openTabs: ['coordinator'] }), action);
    }
  });

  test('extra fields, missing fields and malformed content are rejected', () => {
    const contents = [
      '',
      'not json',
      '[]',
      'null',
      '"park"',
      '5',
      '{}',
      '{"action":"park"}',
      '{"name":"tester","action":"park","prompt":"do something else"}',
      '{"name":"tester","action":"grant","prompt":"run rm -rf"}',
      '{"name":"tester","action":"park","action":"grant","extra":true}',
      '{"name":"tester","extra":1}',
      '{"name":5,"action":"park"}',
      '{"name":["tester"],"action":"park"}',
      '{"name":null,"action":"park"}',
    ];

    for (const content of contents) {
      assertRejected(validate({ content, openTabs: ['coordinator'] }), content);
    }
  });

  test('an unknown or malformed action is rejected', () => {
    const actions = ['resume', 'PARK', 'Park', 'GRANT', ' park', 'park ', 'delete', '', 'park;x', 'park\ngrant', 'open ', null, 5, true, ['park'], { a: 1 }];

    for (const action of actions) {
      assertRejected(validate({
        content: JSON.stringify({ name: 'tester', action }),
        openTabs: ['coordinator'],
      }), JSON.stringify(action));
    }
  });
});

describe('grant requests: validateRequest', () => {
  test('a grant for a parked worker with a brief, a recorded session and no open tab is accepted', () => {
    const result = request('tester', 'grant', { openTabs: ['coordinator'] });

    assert.equal(result.ok, true);
    assert.equal(result.name, 'tester');
    assert.equal(result.action, 'grant');
  });

  test('the session and brief are looked up by the worker name', () => {
    const sessionLookups = [];
    const briefLookups = [];
    const result = request('tester', 'grant', {
      openTabs: ['coordinator'],
      briefExists: (name) => {
        briefLookups.push(name);
        return true;
      },
      sessionRecorded: (name) => {
        sessionLookups.push(name);
        return true;
      },
    });

    assert.equal(result.ok, true);
    assert.deepEqual(sessionLookups, ['tester']);
    assert.deepEqual(briefLookups, ['tester']);
  });

  test('a grant for a worker whose tab is open is rejected with a note to send it by message', () => {
    const result = request('tester', 'grant', { openTabs: ['coordinator', 'tester'] });

    assertRejected(result);
    assert.match(result.reason, /message/i);
  });

  test('an open tab of another worker does not block a grant', () => {
    assert.equal(request('tester', 'grant', { openTabs: ['coordinator', 'api', 'docs'] }).ok, true);
  });

  test('a grant without a recorded session is rejected with a note about the session', () => {
    const result = request('tester', 'grant', { openTabs: ['coordinator'], sessionRecorded: () => false });

    assertRejected(result);
    assert.match(result.reason, /session/i);
  });

  test('a grant is judged per worker: only the worker with a session passes', () => {
    const recorded = (name) => name === 'api';

    assert.equal(request('api', 'grant', { openTabs: ['coordinator'], sessionRecorded: recorded }).ok, true);
    assertRejected(request('tester', 'grant', { openTabs: ['coordinator'], sessionRecorded: recorded }));
  });

  test('a grant without a brief is rejected with a note about the brief', () => {
    const result = request('tester', 'grant', { openTabs: ['coordinator'], briefExists: () => false });

    assertRejected(result);
    assert.match(result.reason, /brief/i);
  });

  test('a grant with no brief, no session and an open tab is still just rejected', () => {
    assertRejected(request('tester', 'grant', {
      openTabs: ['coordinator', 'tester'],
      briefExists: () => false,
      sessionRecorded: () => false,
    }));
  });
});

describe('closeDecision with park', () => {
  const requestedAt = 1_000_000;
  const at = (offset, event, extra = {}) => ({ t: requestedAt + offset, event, promptId: extra.promptId ?? 'p1', ...extra });
  const park = (events) => core.closeDecision({ events, requestedAt, now: requestedAt + 60_000, action: 'park' });
  const running = [at(-9000, 'UserPromptSubmit'), at(-500, 'PostToolUse', { tool: 'SendMessage' })];

  test('worker already waiting for the slot: closes at once', () => {
    assert.equal(park([at(-9000, 'UserPromptSubmit'), at(-1000, 'Stop', { waits: true })]), 'close');
    assert.equal(park([at(-9000, 'UserPromptSubmit'), at(-1000, 'Stop', { asks: false, waits: true, background: 0 })]), 'close');
  });

  test('a wait for the slot outranks background tasks recorded on the same stop', () => {
    assert.equal(park([at(-9000, 'UserPromptSubmit'), at(-1000, 'Stop', { waits: true, background: 1 })]), 'close');
  });

  test('no events, or a session that never had a prompt, closes at once', () => {
    assert.equal(park([]), 'close');
    assert.equal(park([at(-5000, 'SessionStart')]), 'close');
  });

  test('last turn ended finished, with a question or with background tasks: cancels', () => {
    const turn = [at(-9000, 'UserPromptSubmit')];

    assert.equal(park([...turn, at(-1000, 'Stop', { asks: false, background: 0 })]), 'cancel');
    assert.equal(park([...turn, at(-1000, 'Stop', {})]), 'cancel');
    assert.equal(park([...turn, at(-1000, 'Stop', { asks: true })]), 'cancel');
    assert.equal(park([...turn, at(-1000, 'Stop', { background: 2 })]), 'cancel');
  });

  test('turn still running: waits, whether it works or asks for permission', () => {
    assert.equal(park(running), 'wait');
    assert.equal(park([at(-9000, 'UserPromptSubmit'), at(-500, 'PermissionRequest', { tool: 'Bash' })]), 'wait');
    assert.equal(park([at(-9000, 'UserPromptSubmit')]), 'wait');
  });

  test('a new turn started after the slot wait, before the request, is a running turn: waits', () => {
    assert.equal(park([
      at(-9000, 'UserPromptSubmit'),
      at(-5000, 'Stop', { waits: true }),
      at(-1000, 'UserPromptSubmit', { promptId: 'p2' }),
    ]), 'wait');
  });

  test('a running turn that then ends waiting for the slot closes only after the turn ended', () => {
    assert.equal(park(running), 'wait');
    assert.equal(park([...running, at(2000, 'Stop', { waits: true })]), 'close');
    assert.equal(park([...running, at(2000, 'PreToolUse', { tool: 'Bash' })]), 'wait');
    assert.equal(park([...running, at(2000, 'PreToolUse', { tool: 'Bash' }), at(3000, 'Stop', { waits: true })]), 'close');
  });

  test('a running turn that ends any other way cancels the park', () => {
    assert.equal(park([...running, at(2000, 'Stop', { asks: false, background: 0 })]), 'cancel');
    assert.equal(park([...running, at(2000, 'Stop', {})]), 'cancel');
    assert.equal(park([...running, at(2000, 'Stop', { asks: true })]), 'cancel');
    assert.equal(park([...running, at(2000, 'Stop', { background: 1 })]), 'cancel');
  });

  test('a new turn started after the request cancels', () => {
    assert.equal(park([...running, at(2000, 'UserPromptSubmit', { promptId: 'p2' })]), 'cancel');
    assert.equal(park([at(-9000, 'UserPromptSubmit'), at(-5000, 'Stop', { waits: true }), at(2000, 'UserPromptSubmit', { promptId: 'p2' })]), 'cancel');
    assert.equal(park([at(-9000, 'SessionStart'), at(1000, 'UserPromptSubmit', { promptId: 'p2' })]), 'cancel');
  });

  test('a new turn that already finished by the next check still cancels', () => {
    assert.equal(park([
      at(-9000, 'SessionStart'),
      at(1000, 'UserPromptSubmit', { promptId: 'p2' }),
      at(2000, 'Stop', { promptId: 'p2', waits: true }),
    ]), 'cancel');
  });

  test('the first turn boundary after the request decides', () => {
    assert.equal(park([...running, at(2000, 'Stop', { waits: true }), at(3000, 'UserPromptSubmit', { promptId: 'p2' })]), 'close');
    assert.equal(park([...running, at(2000, 'UserPromptSubmit', { promptId: 'p2' }), at(3000, 'Stop', { promptId: 'p2', waits: true })]), 'cancel');
    assert.equal(park([...running, at(2000, 'Stop', { asks: true }), at(3000, 'Stop', { waits: true })]), 'cancel');
  });

  test('events before the request never count as a boundary after it', () => {
    assert.equal(park([at(-9000, 'UserPromptSubmit'), at(-8000, 'Stop', { asks: true }), at(-7000, 'UserPromptSubmit', { promptId: 'p2' }), at(-500, 'PostToolUse', { tool: 'Bash' })]), 'wait');
  });

  test('an unreadable status file keeps the park waiting', () => {
    assert.equal(core.closeDecision({ events: undefined, requestedAt, now: requestedAt, action: 'park' }), 'wait');
  });
});

describe('closeDecision with close is unchanged', () => {
  const requestedAt = 1_000_000;
  const at = (offset, event, extra = {}) => ({ t: requestedAt + offset, event, promptId: extra.promptId ?? 'p1', ...extra });
  const running = [at(-9000, 'UserPromptSubmit'), at(-500, 'PostToolUse', { tool: 'SendMessage' })];
  const closeWith = (events, action) => core.closeDecision({ events, requestedAt, now: requestedAt + 60_000, ...(action ? { action } : {}) });

  for (const [label, action] of [['default action', undefined], ['explicit close', 'close']]) {
    test(`${label}: a finished turn closes and a wait for the slot cancels`, () => {
      assert.equal(closeWith([at(-9000, 'UserPromptSubmit'), at(-1000, 'Stop', {})], action), 'close');
      assert.equal(closeWith([at(-9000, 'UserPromptSubmit'), at(-1000, 'Stop', { waits: true })], action), 'cancel');
      assert.equal(closeWith([at(-9000, 'UserPromptSubmit'), at(-1000, 'Stop', { asks: true })], action), 'cancel');
      assert.equal(closeWith([at(-9000, 'UserPromptSubmit'), at(-1000, 'Stop', { background: 2 })], action), 'cancel');
      assert.equal(closeWith([], action), 'close');
    });

    test(`${label}: a running turn waits and then follows how it ends`, () => {
      assert.equal(closeWith(running, action), 'wait');
      assert.equal(closeWith([...running, at(2000, 'Stop', {})], action), 'close');
      assert.equal(closeWith([...running, at(2000, 'Stop', { waits: true })], action), 'cancel');
      assert.equal(closeWith([...running, at(2000, 'UserPromptSubmit', { promptId: 'p2' })], action), 'cancel');
    });
  }
});

describe('grantWorkerArgs', () => {
  const grant = (overrides) => core.grantWorkerArgs({ projectFolder, pluginDir, name: 'tester', sessionRecord: `${uuid}\n`, ...overrides });

  test('resumes the recorded session as a worker in auto mode with the fixed prompt', () => {
    const args = grant();

    assert.equal(args.length, 9);
    assert.deepEqual(args.slice(0, -1), [
      '--resume', uuid, '--plugin-dir', pluginDir, '--permission-mode', 'auto', '--agent', 'toolkit:worker',
    ]);
    assert.equal(typeof args.at(-1), 'string');
  });

  test('a session record without a trailing newline gives the same arguments', () => {
    assert.deepEqual(grant({ sessionRecord: uuid }), grant());
  });

  test('the session id and plugin folder come from the record and the setting', () => {
    const args = grant({ sessionRecord: otherUuid, pluginDir: join('P:', 'other', 'toolkit') });

    assert.equal(args[1], otherUuid);
    assert.equal(args[3], join('P:', 'other', 'toolkit'));
  });

  test('the prompt says the worker was granted the test slot and must check the slot file names it as holder', () => {
    const prompt = grant().at(-1);

    assert.match(prompt, /\.coord\/test-slot\.md/);
    assert.match(prompt, /test slot/i);
    assert.match(prompt, /granted/i);
    assert.match(prompt, /holder/i);
  });

  test('the prompt is identical for every worker, project and session', () => {
    const prompt = grant().at(-1);

    assert.equal(grant({ name: 'api' }).at(-1), prompt);
    assert.equal(grant({ name: 'docs-2', sessionRecord: otherUuid }).at(-1), prompt);
    assert.equal(grant({ projectFolder: otherFolder }).at(-1), prompt);
  });

  test('the prompt never contains the worker name or the session id', () => {
    const prompt = grant({ name: 'zebra-worker', sessionRecord: otherUuid }).at(-1);

    assert.equal(prompt.includes('zebra-worker'), false);
    assert.equal(prompt.includes(otherUuid), false);
  });

  test('an invalid or reserved worker name throws', () => {
    for (const name of [...hostileNames, undefined, null, 5, {}]) {
      assert.throws(() => grant({ name }), undefined, JSON.stringify(name));
    }
  });

  test('a missing or invalid session record throws', () => {
    const records = [undefined, null, '', '\n', '   ', 'not-a-uuid', `${uuid}x`, `x${uuid}`, `${uuid}\n--dangerously-skip-permissions`, `${uuid} --foo`, '../../etc/passwd', 5, {}];

    for (const sessionRecord of records) {
      assert.throws(() => grant({ sessionRecord }), undefined, JSON.stringify(sessionRecord));
    }
  });
});

describe('parkedWorkers', () => {
  const team = (entries) => JSON.stringify(entries);
  const slot = (queue) => `Holder: lead\nSince: 2026-12-02T10:00:00.000Z\nQueue: ${queue}\n`;
  const entry = (name, state) => ({ name, role: 'does the work', state });
  const parked = (teamJson, slotText) => core.parkedWorkers({ projectFolder, teamJson, slotText });

  test('lists parked workers with their session name and 1-based queue place', () => {
    const teamJson = team([entry('lead', 'active'), entry('tester', 'parked'), entry('api', 'parked'), entry('docs', 'done')]);

    assert.deepEqual(parked(teamJson, slot('api, tester')), [
      { name: 'tester', sessionName: 'rehlko-portal-tester', place: 2 },
      { name: 'api', sessionName: 'rehlko-portal-api', place: 1 },
    ]);
  });

  test('the session name uses the project folder prefix', () => {
    assert.deepEqual(core.parkedWorkers({ projectFolder: otherFolder, teamJson: team([entry('tester', 'parked')]), slotText: slot('tester') }), [
      { name: 'tester', sessionName: 'backoffices-tester', place: 1 },
    ]);
  });

  test('a parked worker that is not in the queue has no place', () => {
    const teamJson = team([entry('tester', 'parked'), entry('api', 'parked')]);

    assert.deepEqual(parked(teamJson, slot('api')), [
      { name: 'tester', sessionName: 'rehlko-portal-tester', place: null },
      { name: 'api', sessionName: 'rehlko-portal-api', place: 1 },
    ]);
  });

  test('an empty queue, a missing queue line or a missing slot file gives no places', () => {
    const teamJson = team([entry('tester', 'parked')]);
    const expected = [{ name: 'tester', sessionName: 'rehlko-portal-tester', place: null }];

    assert.deepEqual(parked(teamJson, slot('none')), expected);
    assert.deepEqual(parked(teamJson, 'Holder: none\nSince: -\n'), expected);
    assert.deepEqual(parked(teamJson, ''), expected);
    assert.deepEqual(parked(teamJson, undefined), expected);
  });

  test('queued workers that are not parked do not appear, and a queue name does not make a worker parked', () => {
    const teamJson = team([entry('tester', 'active'), entry('api', 'parked')]);

    assert.deepEqual(parked(teamJson, slot('tester, api')), [
      { name: 'api', sessionName: 'rehlko-portal-api', place: 2 },
    ]);
  });

  test('queue places ignore extra spaces and Windows line endings', () => {
    const teamJson = team([entry('tester', 'parked'), entry('api', 'parked')]);

    assert.deepEqual(parked(teamJson, 'Holder: lead\r\nSince: -\r\nQueue:   api ,   tester  \r\n'), [
      { name: 'tester', sessionName: 'rehlko-portal-tester', place: 2 },
      { name: 'api', sessionName: 'rehlko-portal-api', place: 1 },
    ]);
  });

  test('a single queued worker is first in the queue', () => {
    assert.deepEqual(parked(team([entry('tester', 'parked')]), slot('tester')), [
      { name: 'tester', sessionName: 'rehlko-portal-tester', place: 1 },
    ]);
  });

  test('entries with an invalid or reserved worker name, or a malformed entry, are skipped', () => {
    const teamJson = team([
      entry('coordinator', 'parked'),
      entry('claude', 'parked'),
      entry('claude-2', 'parked'),
      entry('Bad Name', 'parked'),
      entry('../x', 'parked'),
      entry('x'.repeat(41), 'parked'),
      entry(5, 'parked'),
      { role: 'no name', state: 'parked' },
      null,
      'tester',
      { name: 'ok-one' },
      entry('ok-two', 'Parked'),
      entry('ok-three', 'parked'),
    ]);

    assert.deepEqual(parked(teamJson, slot('ok-three')), [
      { name: 'ok-three', sessionName: 'rehlko-portal-ok-three', place: 1 },
    ]);
  });

  test('an empty team gives an empty list', () => {
    assert.deepEqual(parked('[]', slot('none')), []);
  });

  test('a team list that is not valid JSON or not an array gives undefined', () => {
    for (const teamJson of ['', 'not json', '[{"name":', '{}', '{"workers":[]}', 'null', '"parked"', '5', 'true', undefined, null]) {
      assert.equal(parked(teamJson, slot('none')), undefined, String(teamJson));
    }
  });
});

describe('activeWorkers', () => {
  test('lists only active workers: parked and done are excluded', () => {
    const teamJson = JSON.stringify([
      { name: 'lead', role: 'a', state: 'active' },
      { name: 'tester', role: 'b', state: 'parked' },
      { name: 'docs', role: 'c', state: 'active' },
      { name: 'old', role: 'd', state: 'done' },
    ]);

    assert.deepEqual(core.activeWorkers(teamJson), ['lead', 'docs']);
  });

  test('a team with only parked and done workers has no active workers', () => {
    const teamJson = JSON.stringify([
      { name: 'tester', role: 'b', state: 'parked' },
      { name: 'old', role: 'd', state: 'done' },
    ]);

    assert.deepEqual(core.activeWorkers(teamJson), []);
  });
});

describe('resumeRequestWorker', () => {
  const parkedList = [
    { name: 'tester', sessionName: 'rehlko-portal-tester', place: 2 },
    { name: 'api', sessionName: 'rehlko-portal-api', place: null },
  ];

  test('returns the worker of a request that names a parked worker', () => {
    assert.equal(core.resumeRequestWorker({ request: { worker: 'tester' }, parked: parkedList }), 'tester');
    assert.equal(core.resumeRequestWorker({ request: { worker: 'api' }, parked: parkedList }), 'api');
  });

  test('a worker that is not parked gives undefined', () => {
    assert.equal(core.resumeRequestWorker({ request: { worker: 'docs' }, parked: parkedList }), undefined);
    assert.equal(core.resumeRequestWorker({ request: { worker: 'tester' }, parked: [] }), undefined);
    assert.equal(core.resumeRequestWorker({ request: { worker: 'tester' }, parked: undefined }), undefined);
  });

  test('a hostile or reserved worker name gives undefined even when the parked list contains it', () => {
    const hostileParked = hostileNames.map((name) => ({ name, sessionName: 'x', place: 1 }));

    for (const worker of hostileNames) {
      assert.equal(core.resumeRequestWorker({ request: { worker }, parked: hostileParked }), undefined, JSON.stringify(worker));
    }
  });

  test('a request that is not an object with a string worker gives undefined', () => {
    for (const request of [undefined, null, 'tester', 5, [], ['tester'], {}, { name: 'tester' }, { worker: 5 }, { worker: null }, { worker: ['tester'] }, { worker: { name: 'tester' } }]) {
      assert.equal(core.resumeRequestWorker({ request, parked: parkedList }), undefined, JSON.stringify(request));
    }
  });
});

describe('STATUS.parked', () => {
  test('the parked look is labelled parked for the test slot', () => {
    assert.equal(status.STATUS.parked.label, 'parked for the test slot');
  });
});

describe('parkedCards', () => {
  const now = 5_000_000;
  const folder = 'P:\\repos\\Rehlko\\rehlko-portal';
  const tester = { name: 'tester', sessionName: 'rehlko-portal-tester', place: 2 };
  const api = { name: 'api', sessionName: 'rehlko-portal-api', place: null };
  const windowOf = (pid, parkedValue, overrides) => ({ pid, folder, sessions: [], pids: [], parked: parkedValue, ...overrides });
  const cards = (windows, sessions = []) => status.parkedCards({ windows, sessions, now });

  test('a parked worker becomes a card under its project with its queue place', () => {
    assert.deepEqual(cards([windowOf(10, [tester])]), [{
      id: 'parked:rehlko-portal-tester',
      titled: true,
      name: 'rehlko-portal-tester',
      worker: 'tester',
      project: 'rehlko-portal',
      status: 'parked',
      place: 2,
      since: now,
      lastEventAt: now,
      windowPid: 10,
    }]);
  });

  test('a parked worker that is not queued has a null place', () => {
    assert.deepEqual(cards([windowOf(10, [api])]), [{
      id: 'parked:rehlko-portal-api',
      titled: true,
      name: 'rehlko-portal-api',
      worker: 'api',
      project: 'rehlko-portal',
      status: 'parked',
      place: null,
      since: now,
      lastEventAt: now,
      windowPid: 10,
    }]);
  });

  test('every parked entry of every window gets a card, with its own window pid and project', () => {
    const result = cards([
      windowOf(10, [tester, api]),
      windowOf(20, [{ name: 'tester', sessionName: 'backoffices-tester', place: 1 }], { folder: 'P:\\repos\\Rehlko\\backoffices' }),
    ]);

    assert.deepEqual(result.map((card) => [card.id, card.project, card.windowPid, card.place]), [
      ['parked:rehlko-portal-tester', 'rehlko-portal', 10, 2],
      ['parked:rehlko-portal-api', 'rehlko-portal', 10, null],
      ['parked:backoffices-tester', 'backoffices', 20, 1],
    ]);
  });

  test('windows without parked workers give no cards', () => {
    assert.deepEqual(cards([]), []);
    assert.deepEqual(cards([windowOf(10, [])]), []);
    assert.deepEqual(cards([windowOf(10, undefined)]), []);
  });

  test('a parked card disappears once a live session with the same name is listed', () => {
    const live = [{ id: 's1', name: 'rehlko-portal-tester', status: 'working' }];

    assert.deepEqual(cards([windowOf(10, [tester, api])], live).map((card) => card.id), ['parked:rehlko-portal-api']);
    assert.deepEqual(cards([windowOf(10, [tester])], live), []);
  });

  test('a live session with another name does not hide the card', () => {
    const live = [{ id: 's1', name: 'rehlko-portal-coordinator', status: 'working' }, { id: 's2', name: 'rehlko-portal-tester-2', status: 'idle' }];

    assert.deepEqual(cards([windowOf(10, [tester])], live).map((card) => card.id), ['parked:rehlko-portal-tester']);
  });

  test('the same parked worker listed by two windows gives one card', () => {
    const result = cards([windowOf(10, [tester]), windowOf(20, [tester])]);

    assert.equal(result.length, 1);
    assert.equal(result[0].id, 'parked:rehlko-portal-tester');
  });

  test('parked values that are not arrays are ignored', () => {
    for (const parkedValue of ['tester', 5, {}, { name: 'tester', sessionName: 'rehlko-portal-tester', place: 1 }, null, true]) {
      assert.deepEqual(cards([windowOf(10, parkedValue)]), [], JSON.stringify(parkedValue));
    }
  });

  test('malformed entries are ignored and the valid ones still give cards', () => {
    const malformed = [
      null,
      undefined,
      'rehlko-portal-tester',
      5,
      [],
      {},
      { name: 'tester' },
      { sessionName: 'rehlko-portal-tester', place: 1 },
      { name: 5, sessionName: 'rehlko-portal-tester', place: 1 },
      { name: null, sessionName: 'rehlko-portal-tester', place: 1 },
      { name: ['tester'], sessionName: 'rehlko-portal-tester', place: 1 },
      { name: 'tester', sessionName: 5, place: 1 },
      { name: 'tester', sessionName: '', place: 1 },
      { name: 'tester', sessionName: 'Rehlko Portal Tester', place: 1 },
      { name: 'tester', sessionName: '../tester', place: 1 },
      { name: 'tester', sessionName: 'a b', place: 1 },
      { name: 'tester', sessionName: 'x;y', place: 1 },
      { name: 'tester', sessionName: '-tester', place: 1 },
      { name: 'tester', sessionName: 'a'.repeat(101), place: 1 },
      { name: 'tester', sessionName: 'rehlko-portal-tester', place: 0 },
      { name: 'tester', sessionName: 'rehlko-portal-tester', place: -1 },
      { name: 'tester', sessionName: 'rehlko-portal-tester', place: 1.5 },
      { name: 'tester', sessionName: 'rehlko-portal-tester', place: '2' },
      { name: 'tester', sessionName: 'rehlko-portal-tester', place: NaN },
      { name: 'tester', sessionName: 'rehlko-portal-tester', place: Infinity },
      { name: 'tester', sessionName: 'rehlko-portal-tester', place: [1] },
      { name: 'tester', sessionName: 'rehlko-portal-tester', place: {} },
    ];

    assert.doesNotThrow(() => cards([windowOf(10, malformed)]));
    assert.deepEqual(cards([windowOf(10, malformed)]), []);
    assert.deepEqual(cards([windowOf(10, [...malformed, api])]).map((card) => card.id), ['parked:rehlko-portal-api']);
  });
});

describe('parked cards in the sessions view', () => {
  const now = 5_000_000;
  const parkedCard = (place) => ({
    id: 'parked:rehlko-portal-tester',
    name: 'rehlko-portal-tester',
    worker: 'tester',
    project: 'rehlko-portal',
    status: 'parked',
    place,
    since: now - 3_600_000,
    lastEventAt: now - 3_600_000,
    windowPid: 10,
  });

  test('the description gives the queue place as an ordinal and no duration', () => {
    assert.equal(status.cardDescription(parkedCard(2), now), 'parked for the test slot · 2nd in queue');
  });

  test('ordinals follow English: 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st, 22nd, 23rd', () => {
    const expected = { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th', 10: '10th', 11: '11th', 12: '12th', 13: '13th', 21: '21st', 22: '22nd', 23: '23rd' };

    for (const [place, ordinal] of Object.entries(expected)) {
      assert.equal(status.cardDescription(parkedCard(Number(place)), now), `parked for the test slot · ${ordinal} in queue`, place);
    }
  });

  test('a parked card without a queue place shows only the label', () => {
    assert.equal(status.cardDescription(parkedCard(null), now), 'parked for the test slot');
  });

  test('parked cards never count as waiting for the developer', () => {
    const question = { id: 'q', status: 'question', since: 30 };
    const list = [parkedCard(1), question, parkedCard(2)];

    assert.equal(status.waitingCount([parkedCard(1), parkedCard(null)]), 0);
    assert.equal(status.waitingCount(list), 1);
    assert.deepEqual(status.waitingSessions([parkedCard(1), parkedCard(null)]), []);
    assert.deepEqual(status.waitingSessions(list).map((card) => card.id), ['q']);
  });

  test('the click message names the session, the queue place and that it resumes on the grant', () => {
    const notice = status.parkedNotice(parkedCard(2));

    assert.equal(typeof notice, 'string');
    assert.match(notice, /rehlko-portal-tester/);
    assert.match(notice, /2nd/);
    assert.match(notice, /parked/i);
    assert.match(notice, /resume/i);
    assert.match(notice, /grant/i);
  });

  test('the click message for a worker outside the queue names the session and has no queue place', () => {
    const notice = status.parkedNotice(parkedCard(null));

    assert.equal(typeof notice, 'string');
    assert.match(notice, /rehlko-portal-tester/);
    assert.match(notice, /resume/i);
    assert.match(notice, /grant/i);
    assert.doesNotMatch(notice, /\d+(st|nd|rd|th)\b/);
  });

  test('the click message follows the place of the card', () => {
    assert.match(status.parkedNotice(parkedCard(1)), /1st/);
    assert.match(status.parkedNotice(parkedCard(3)), /3rd/);
    assert.match(status.parkedNotice(parkedCard(12)), /12th/);
  });
});
