import { spawn } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const MAX_OUTPUT = 2_000_000;
const windows = process.platform === 'win32';
const running = new Set();

/** Stop the command and everything it started. */
function killTree(child) {
  try {
    if (windows) spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
    else process.kill(-child.pid, 'SIGKILL');
  } catch {
    // Already gone.
  }
}

export function killAll() {
  for (const child of running) killTree(child);
}

/**
 * Run a command once, at a chosen moment.
 *
 * @param {object} options
 * @param {string[]} options.command
 * @param {string} options.cwd
 * @param {number|null} options.epoch  When the command thinks it starts. null = the real time.
 * @param {string} options.tz          IANA time zone.
 * @param {Array} options.clocks       Clock modules, see docs/writing-clocks.md.
 * @param {string[]} [options.pins]    Clock reads ("file:line") that get the real time anyway.
 * @param {boolean} [options.trace]    Record which lines read the clock.
 * @param {number} [options.timeout]   Milliseconds.
 */
export async function run({ command, cwd, epoch, tz, clocks, pins = [], trace = false, timeout = 0 }) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'doomsday-'));
  // When Doomsday itself runs under a fake clock, Date.now() is shifted but the child's clock is not.
  const outer = Number(process.env.DOOMSDAY_OFFSET ?? 0);
  const started = performance.now();
  const env = {
    CI: 'true', // keeps test runners out of watch mode and stops them writing snapshots
    ...process.env,
    TURBO_FORCE: 'true', // a cached result says nothing about another date
    NX_SKIP_NX_CACHE: 'true',
    TZ: tz,
    DOOMSDAY_OFFSET: String(epoch === null ? outer : Math.round(epoch - Date.now() + outer)),
    DOOMSDAY_DIR: dir,
    DOOMSDAY_ROOT: await realpath(cwd),
    DOOMSDAY_PINS: JSON.stringify(pins),
    DOOMSDAY_TRACE: trace ? '1' : '0',
  };
  for (const clock of clocks) Object.assign(env, clock.env({ env, epoch: epoch ?? Date.now(), tz }));

  try {
    const result = await new Promise((resolve, reject) => {
      const child = spawn(command[0], command.slice(1), {
        cwd,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: !windows,
        shell: windows,
      });
      running.add(child);
      let output = '';
      let timedOut = false;
      const collect = (chunk) => {
        if (output.length < MAX_OUTPUT) output += chunk;
      };
      child.stdout.setEncoding('utf8').on('data', collect);
      child.stderr.setEncoding('utf8').on('data', collect);
      const timer =
        timeout > 0 &&
        setTimeout(() => {
          timedOut = true;
          killTree(child);
        }, timeout);
      child.on('error', (error) => {
        clearTimeout(timer);
        running.delete(child);
        reject(error);
      });
      // Not "close": a background process left behind would keep the pipes open forever.
      child.on('exit', (code) => {
        clearTimeout(timer);
        const ms = performance.now() - started;
        setTimeout(() => {
          killTree(child);
          running.delete(child);
          child.stdout.destroy();
          child.stderr.destroy();
          resolve({ ok: code === 0 && !timedOut, code, timedOut, output, ms });
        }, 20);
      });
    });
    const log = await readFile(path.join(dir, 'clock.log'), 'utf8').catch(() => '');
    const entries = (kind) => [
      ...new Set(log.split('\n').filter((l) => l.startsWith(`${kind} `)).map((l) => l.slice(kind.length + 1))),
    ];
    return { ...result, loaded: entries('load'), conflicts: entries('conflict'), sites: entries('read') };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
