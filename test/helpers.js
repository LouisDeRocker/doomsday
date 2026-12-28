import { mkdtempSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import node from '../src/clocks/node.js';
import python from '../src/clocks/python.js';
import { run } from '../src/runner.js';

/** Create a throwaway project from { 'path/to/file': 'contents' }. */
export function project(files) {
  const dir = realpathSync.native(mkdtempSync(path.join(os.tmpdir(), 'doomsday-test-')));
  for (const [name, contents] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), contents);
  }
  return dir;
}

export const at = (command, cwd, date, options = {}) =>
  run({
    command,
    cwd,
    epoch: date === null ? null : Date.parse(date),
    tz: 'UTC',
    clocks: [node, python],
    timeout: 60_000,
    ...options,
  });
