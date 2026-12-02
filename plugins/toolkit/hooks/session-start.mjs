import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';

const COORDINATOR_AGENT = 'toolkit:coordinator';
const WORKER_AGENT = 'toolkit:worker';
const SUPERVISOR_AGENT = 'toolkit:supervisor';
const RECORDED_AGENTS = [COORDINATOR_AGENT, WORKER_AGENT, SUPERVISOR_AGENT];
const PULL_TIMEOUT_MS = 60_000;
const SESSION_NAME = /^[a-z0-9][a-z0-9-]{0,99}$/;
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const recordSession = ({ cwd, session_title: sessionName, session_id: sessionId }) => {
  const coordDir = join(cwd, '.coord');
  const recordable = existsSync(coordDir) && SESSION_NAME.test(sessionName ?? '') && SESSION_ID.test(sessionId ?? '');

  if (!recordable)
    return;

  mkdirSync(join(coordDir, 'sessions'), { recursive: true });
  writeFileSync(join(coordDir, 'sessions', `${sessionName}.id`), `${sessionId}\n`);
};

const collabScript = () => join(homedir(), '.claude', 'skills', 'collab', 'scripts', 'collab.mjs');

const firstLine = (value) => String(value).trim().split(/\r?\n/)[0];

const recapContext = (stdout) => {
  try {
    const result = JSON.parse(stdout);

    if (!result.recap)
      return 'Collab pull already run for this session: this project has no team mailbox, so there is no recap to report.';

    return `Team recap from the collab pull, already run for this session. Report it first, exactly as returned, and do not pull again:\n${result.recap}`;
  } catch {
    return `Collab pull failed: unreadable output (${firstLine(stdout)}).`;
  }
};

const pullTeam = (repository) => new Promise((resolve) => {
  const script = collabScript();

  if (!existsSync(script)) {
    resolve(`Collab pull failed: the collab skill script was not found at ${script}.`);

    return;
  }

  const args = [script, '--collab', 'pull', '--repository', repository];

  execFile(process.execPath, args, { timeout: PULL_TIMEOUT_MS }, (error, stdout, stderr) => {
    resolve(error ? `Collab pull failed: ${firstLine(stderr || error.message)}` : recapContext(stdout));
  });
});

const readInput = async () => {
  try {
    return JSON.parse(await text(process.stdin));
  } catch (error) {
    process.stderr.write(`toolkit session-start hook: unreadable hook input (${firstLine(error.message)}).\n`);

    return {};
  }
};

const input = await readInput();

if (RECORDED_AGENTS.includes(input.agent_type))
  recordSession(input);

if (input.agent_type === COORDINATOR_AGENT && input.source === 'startup') {
  const additionalContext = await pullTeam(input.cwd);

  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext } }));
}
