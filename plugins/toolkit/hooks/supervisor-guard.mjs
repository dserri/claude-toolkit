import { existsSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { text } from 'node:stream/consumers';

const SUPERVISOR_AGENT = 'toolkit:supervisor';
const PATH_TOOLS = new Set(['Write', 'Edit', 'MultiEdit']);
const DENIED_TOOLS = new Set(['NotebookEdit']);

const realTarget = (target) => {
  const missing = [];
  let existing = target;

  while (!existsSync(existing)) {
    const parent = dirname(existing);

    if (parent === existing)
      return undefined;

    missing.unshift(basename(existing));
    existing = parent;
  }

  return join(realpathSync.native(existing), ...missing);
};

const comparable = (value) => (process.platform === 'win32' ? value.toLowerCase() : value);

const isInsideBoard = (cwd, filePath) => {
  const board = join(cwd, '.coord');

  if (typeof filePath !== 'string' || filePath === '' || !existsSync(board))
    return false;

  const target = realTarget(resolve(cwd, filePath));

  if (target === undefined)
    return false;

  const fromBoard = relative(comparable(realpathSync.native(board)), comparable(target));

  return fromBoard !== '' && !fromBoard.startsWith('..') && !isAbsolute(fromBoard);
};

const denyReason = ({ cwd, tool_name: toolName, tool_input: toolInput }) => {
  if (DENIED_TOOLS.has(toolName))
    return `The supervisor cannot use ${toolName}; work in a project goes through its coordinator.`;

  if (!PATH_TOOLS.has(toolName))
    return undefined;

  if (typeof cwd === 'string' && isInsideBoard(cwd, toolInput?.file_path))
    return undefined;

  return 'The supervisor writes only inside its own board, <root>/.coord/; changes in a project go through its coordinator.';
};

const readInput = async () => {
  try {
    return JSON.parse(await text(process.stdin));
  } catch {
    return {};
  }
};

const input = await readInput();

if (input.agent_type === SUPERVISOR_AGENT) {
  const reason = denyReason(input);

  if (reason)
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } }));
}
