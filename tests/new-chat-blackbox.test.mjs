import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import core from '../vscode/core.js';
import status from '../vscode/status-core.js';

const folder = 'P:\\repos\\Rehlko\\rehlko-portal';
const uuid = '0f8fad5b-d9cb-469f-a165-70867728950e';
const otherUuid = '1a2b3c4d-1111-4222-8333-444455556666';

describe('chat names', () => {
  test('PLAIN_TAB is claude', () => {
    assert.equal(core.PLAIN_TAB, 'claude');
  });

  test('isChatName accepts claude and claude-<digits>', () => {
    assert.equal(core.isChatName('claude'), true);
    assert.equal(core.isChatName('claude-2'), true);
    assert.equal(core.isChatName('claude-10'), true);
  });

  test('isChatName rejects everything else', () => {
    for (const name of ['claude-', 'claude-x', 'claude2', 'my-claude', 'coordinator', 'Claude', 'claude-2a', '', undefined, null, 5, {}]) {
      assert.equal(core.isChatName(name), false, String(name));
    }
  });

  test('reserved names are rejected as worker names', () => {
    for (const name of ['coordinator', 'claude', 'claude-2', 'claude-10', 'claude-123']) {
      assert.equal(core.isWorkerName(name), false, name);
    }
  });

  test('similar names stay valid worker names', () => {
    for (const name of ['claude-x', 'claude2', 'my-claude', 'api']) {
      assert.equal(core.isWorkerName(name), true, name);
    }
  });
});

describe('session names and args', () => {
  test('plainSessionName defaults to claude', () => {
    assert.equal(core.plainSessionName(folder), 'rehlko-portal-claude');
  });

  test('plainSessionName uses the given tab name', () => {
    assert.equal(core.plainSessionName(folder, 'claude-3'), 'rehlko-portal-claude-3');
  });

  test('plainArgs names the session', () => {
    assert.deepEqual(core.plainArgs({ projectFolder: folder }), ['--name', 'rehlko-portal-claude']);
    assert.deepEqual(core.plainArgs({ projectFolder: folder, name: 'claude-2' }), ['--name', 'rehlko-portal-claude-2']);
  });
});

describe('newChatTab', () => {
  test('takes claude when nothing is taken', () => {
    assert.deepEqual(core.newChatTab(folder, () => false), { name: 'claude', sessionName: 'rehlko-portal-claude' });
  });

  test('takes the first free candidate', () => {
    const taken = new Set(['claude', 'claude-2']);

    assert.deepEqual(core.newChatTab(folder, (name) => taken.has(name)), { name: 'claude-3', sessionName: 'rehlko-portal-claude-3' });
  });

  test('fills a gap left by a closed chat', () => {
    const taken = new Set(['claude', 'claude-3']);

    assert.equal(core.newChatTab(folder, (name) => taken.has(name)).name, 'claude-2');
  });

  test('passes the tab name and session name to isTaken', () => {
    const calls = [];

    core.newChatTab(folder, (name, sessionName) => {
      calls.push([name, sessionName]);
      return calls.length < 3;
    });

    assert.deepEqual(calls, [
      ['claude', 'rehlko-portal-claude'],
      ['claude-2', 'rehlko-portal-claude-2'],
      ['claude-3', 'rehlko-portal-claude-3']
    ]);
  });

  test('can be taken by session name', () => {
    const result = core.newChatTab(folder, (name, sessionName) => sessionName === 'rehlko-portal-claude');

    assert.equal(result.name, 'claude-2');
  });
});

describe('kept chats helpers', () => {
  test('withChat appends a new entry without mutating', () => {
    const chats = [{ name: 'claude' }];
    const next = core.withChat(chats, 'claude-2');

    assert.deepEqual(next, [{ name: 'claude' }, { name: 'claude-2' }]);
    assert.deepEqual(chats, [{ name: 'claude' }]);
    assert.notEqual(next, chats);
  });

  test('withChat returns the same array when the name exists', () => {
    const chats = [{ name: 'claude', sessionId: uuid }];

    assert.equal(core.withChat(chats, 'claude'), chats);
  });

  test('withChatSession sets the session id', () => {
    const chats = [{ name: 'claude' }, { name: 'claude-2' }];
    const next = core.withChatSession(chats, 'claude-2', uuid);

    assert.deepEqual(next, [{ name: 'claude' }, { name: 'claude-2', sessionId: uuid }]);
    assert.deepEqual(chats, [{ name: 'claude' }, { name: 'claude-2' }]);
  });

  test('withChatSession replaces a different id', () => {
    const next = core.withChatSession([{ name: 'claude', sessionId: uuid }], 'claude', otherUuid);

    assert.deepEqual(next, [{ name: 'claude', sessionId: otherUuid }]);
  });

  test('withChatSession returns the same array when the id is unchanged', () => {
    const chats = [{ name: 'claude', sessionId: uuid }];

    assert.equal(core.withChatSession(chats, 'claude', uuid), chats);
  });

  test('withChatSession returns the same array when the entry is missing', () => {
    const chats = [{ name: 'claude' }];

    assert.equal(core.withChatSession(chats, 'claude-2', uuid), chats);
  });

  test('withoutChat removes the entry', () => {
    const chats = [{ name: 'claude' }, { name: 'claude-2', sessionId: uuid }];

    assert.deepEqual(core.withoutChat(chats, 'claude'), [{ name: 'claude-2', sessionId: uuid }]);
    assert.deepEqual(core.withoutChat(chats, 'claude-9'), chats);
  });
});

describe('keptChats validation', () => {
  test('non-array input gives an empty list', () => {
    for (const value of [undefined, null, 'claude', 5, {}, { name: 'claude' }]) {
      assert.deepEqual(core.keptChats(value), []);
    }
  });

  test('valid entries are kept', () => {
    assert.deepEqual(
      core.keptChats([{ name: 'claude', sessionId: uuid }, { name: 'claude-2' }]),
      [{ name: 'claude', sessionId: uuid }, { name: 'claude-2' }]
    );
  });

  test('names that are not chat names are dropped', () => {
    assert.deepEqual(
      core.keptChats([{ name: 'coordinator' }, { name: 'claude-x' }, { name: 'api' }, { name: 'claude --evil' }, { name: 5 }, {}, { name: 'claude-3' }]),
      [{ name: 'claude-3' }]
    );
  });

  test('a non-UUID session id is dropped but the entry is kept', () => {
    assert.deepEqual(
      core.keptChats([
        { name: 'claude', sessionId: 'not-a-uuid' },
        { name: 'claude-2', sessionId: '--dangerously-skip-permissions' },
        { name: 'claude-3', sessionId: 42 },
        { name: 'claude-4', sessionId: `${uuid} ; rm -rf /` }
      ]),
      [{ name: 'claude' }, { name: 'claude-2' }, { name: 'claude-3' }, { name: 'claude-4' }]
    );
  });

  test('a UUID is accepted in upper case', () => {
    const upper = uuid.toUpperCase();

    assert.deepEqual(core.keptChats([{ name: 'claude', sessionId: upper }]), [{ name: 'claude', sessionId: upper }]);
  });

  test('non-object entries are dropped', () => {
    assert.deepEqual(core.keptChats([null, undefined, 'claude', 7, true, ['claude'], { name: 'claude' }]), [{ name: 'claude' }]);
  });

  test('the first occurrence of a duplicate name wins', () => {
    assert.deepEqual(
      core.keptChats([{ name: 'claude', sessionId: uuid }, { name: 'claude', sessionId: otherUuid }, { name: 'claude' }]),
      [{ name: 'claude', sessionId: uuid }]
    );
  });

  test('extra fields are not kept', () => {
    assert.deepEqual(core.keptChats([{ name: 'claude', sessionId: uuid, extra: 'x' }]), [{ name: 'claude', sessionId: uuid }]);
  });
});

describe('restoreChatArgs', () => {
  test('resumes by session id when valid', () => {
    assert.deepEqual(core.restoreChatArgs({ projectFolder: folder, name: 'claude', sessionId: uuid }), ['--resume', uuid]);
  });

  test('starts a new conversation under the same name without an id', () => {
    assert.deepEqual(core.restoreChatArgs({ projectFolder: folder, name: 'claude-2' }), ['--name', 'rehlko-portal-claude-2']);
  });

  test('an invalid session id is never passed to --resume', () => {
    for (const sessionId of ['nope', '--flag', `${uuid}x`, '', 12, null]) {
      assert.deepEqual(
        core.restoreChatArgs({ projectFolder: folder, name: 'claude', sessionId }),
        ['--name', 'rehlko-portal-claude']
      );
    }
  });

  test('throws for a name that is not a chat name', () => {
    assert.throws(() => core.restoreChatArgs({ projectFolder: folder, name: 'coordinator', sessionId: uuid }));
    assert.throws(() => core.restoreChatArgs({ projectFolder: folder, name: 'claude-x' }));
    assert.throws(() => core.restoreChatArgs({ projectFolder: folder, name: '--evil' }));
  });
});

describe('freshChatRequest', () => {
  const now = 1_000_000_000;

  test('a request written within the last minute counts', () => {
    assert.equal(status.freshChatRequest({ at: now - 5000 }, now), true);
  });

  test('a request left behind for longer is ignored', () => {
    assert.equal(status.freshChatRequest({ at: now - 61_000 }, now), false);
  });

  test('missing, malformed or future timestamps are ignored', () => {
    for (const request of [undefined, null, {}, { at: 'soon' }, { at: Number.NaN }, { at: now + 1000 }])
      assert.equal(status.freshChatRequest(request, now), false, JSON.stringify(request));
  });
});

describe('promptedSessionId', () => {
  const sessions = [
    { id: 'fresh', pid: 10, status: 'idle' },
    { id: 'used', pid: 20, status: 'finished' },
    { id: 'busy', pid: 30, status: 'working' },
  ];

  test('a tab whose session never had a prompt records nothing', () => {
    assert.equal(status.promptedSessionId(sessions, 10), undefined);
  });

  test('a tab whose session had a prompt records that session', () => {
    assert.equal(status.promptedSessionId(sessions, 20), 'used');
    assert.equal(status.promptedSessionId(sessions, 30), 'busy');
  });

  test('a tab without a session records nothing', () => {
    assert.equal(status.promptedSessionId(sessions, 99), undefined);
  });
});

describe('folderName', () => {
  test('takes the last segment with either separator', () => {
    assert.equal(status.folderName('P:\\repos\\api'), 'api');
    assert.equal(status.folderName('/home/dev/api'), 'api');
    assert.equal(status.folderName('C:/repos\\mixed/api'), 'api');
  });

  test('ignores trailing separators', () => {
    assert.equal(status.folderName('P:\\repos\\api\\'), 'api');
    assert.equal(status.folderName('/home/dev/api/'), 'api');
  });

  test('empty gives empty', () => {
    assert.equal(status.folderName(''), '');
  });
});

describe('chatWindow', () => {
  const win = (pid, folderPath) => ({ pid, folder: folderPath, sessions: [], pids: [] });

  test('prefers this window when it matches', () => {
    const own = win(2, 'P:\\repos\\api');
    const windows = [win(1, 'P:\\repos\\api'), own, win(3, 'P:\\repos\\other')];

    assert.equal(status.chatWindow('api', 2, windows), own);
  });

  test('otherwise takes the first other matching window', () => {
    const first = win(1, '/home/dev/api');
    const windows = [win(5, 'P:\\repos\\web'), first, win(3, 'P:\\repos\\api')];

    assert.equal(status.chatWindow('api', 9, windows), first);
  });

  test('matches on the last path segment with either separator', () => {
    const windows = [win(1, 'P:\\repos\\api'), win(2, '/home/dev/web')];

    assert.equal(status.chatWindow('web', 9, windows), windows[1]);
    assert.equal(status.chatWindow('api', 9, windows), windows[0]);
  });

  test('uses an exact segment match, not a substring', () => {
    const windows = [win(1, 'P:\\repos\\api-gateway'), win(2, 'P:\\repos\\my-api')];

    assert.equal(status.chatWindow('api', 9, windows), undefined);
  });

  test('no match gives undefined', () => {
    assert.equal(status.chatWindow('api', 1, [win(1, 'P:\\repos\\web')]), undefined);
    assert.equal(status.chatWindow('api', 1, []), undefined);
  });

  test('a window with an empty folder never matches', () => {
    assert.equal(status.chatWindow('api', 1, [win(1, ''), win(2, '')]), undefined);
    assert.equal(status.chatWindow('', 1, [win(1, ''), win(2, 'P:\\repos\\api')]), undefined);
  });

  test('this window is skipped when it does not match', () => {
    const other = win(2, 'P:\\repos\\api');

    assert.equal(status.chatWindow('api', 1, [win(1, 'P:\\repos\\web'), other]), other);
  });
});
