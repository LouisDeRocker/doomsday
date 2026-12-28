import assert from 'node:assert/strict';
import { chmodSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { at, project } from './helpers.js';

const DATE = '2028-02-29T12:00Z';

test('a command that hangs is stopped, together with its children', async () => {
  // The child writes the time to a file for as long as it lives.
  const cwd = project({
    'child.js': "setInterval(() => require('node:fs').writeFileSync('alive', String(process.hrtime.bigint())), 20);",
    'main.js': "require('node:child_process').spawn('node', ['child.js']);\nsetInterval(() => {}, 1000);\n",
  });
  const result = await at(['node', 'main.js'], cwd, DATE, { timeout: 2500 });
  assert.ok(result.timedOut && !result.ok);
  assert.ok(result.ms < 15_000);
  const alive = () => readFileSync(path.join(cwd, 'alive'), 'utf8');
  const before = alive();
  await new Promise((done) => setTimeout(done, 300));
  assert.equal(alive(), before);
});

test('a background process left behind does not block the result', async () => {
  const cwd = project({
    'main.js': `require('node:child_process')
      .spawn('node', ['-e', 'setTimeout(() => {}, 12000)'], { stdio: 'inherit', detached: true }).unref();
      console.log('done');`,
  });
  const result = await at(['node', 'main.js'], cwd, DATE);
  assert.ok(result.ok);
  assert.ok(result.ms < 10_000);
});

test('arguments arrive exactly as they were given', async () => {
  const args = ['a b', 'say "hi"', '100%', '%PATH%', 'x&y|z', '<in>', '^caret', 'back\\slash\\', "it's", '', '!bang!', '(1)'];
  const cwd = project({
    'show.js': 'console.log(JSON.stringify(process.argv.slice(2)));',
    'show.cmd': '@node "%~dp0show.js" %*\r\n',
    show: '#!/bin/sh\nexec node "$(dirname "$0")/show.js" "$@"\n',
  });
  chmodSync(path.join(cwd, 'show'), 0o755);
  for (const command of [['node', 'show.js'], [path.join(cwd, 'show')]]) {
    const { output } = await at([...command, ...args], cwd, DATE);
    assert.deepEqual(JSON.parse(output), args);
  }
});

test('output does not give away where the project lives', async () => {
  const cwd = project({ 'src/main.js': 'console.log(__filename);' });
  assert.equal((await at(['node', 'src/main.js'], cwd, DATE)).output.trim(), path.join('src', 'main.js'));
});

test('a missing command is an error, not a failed run', async () => {
  await assert.rejects(at(['no-such-command-here'], process.cwd(), DATE), { code: 'ENOENT' });
});
