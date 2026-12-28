import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { at, project } from './helpers.js';

const DATE = '2028-02-29T12:00Z';

test('a command that hangs is stopped, together with its children', async () => {
  const cwd = project({
    'child.js': 'setInterval(() => {}, 1000);',
    'main.js': "console.log(require('node:child_process').spawn('node', ['child.js']).pid);\nwhile (true);\n",
  });
  const result = await at(['node', 'main.js'], cwd, DATE, { timeout: 1500 });
  assert.ok(result.timedOut && !result.ok);
  assert.ok(result.ms < 5000);
  await new Promise((done) => setTimeout(done, 100));
  const pid = Number(result.output);
  assert.ok(pid > 0);
  // Nothing left, or a zombie that this container has no init process to clean up.
  assert.match(spawnSync('ps', ['-o', 'stat=', '-p', String(pid)]).stdout.toString().trim(), /^(Z.*)?$/);
});

test('a background process left behind does not block the result', async () => {
  const cwd = project({
    'main.js': "require('node:child_process').spawn('sleep', ['30'], { stdio: 'inherit' }).unref();\nconsole.log('done');\n",
  });
  const result = await at(['node', 'main.js'], cwd, DATE);
  assert.ok(result.ok);
  assert.ok(result.ms < 5000);
});

test('output does not give away where the project lives', async () => {
  const cwd = project({ 'src/main.js': 'console.log(__filename);' });
  assert.equal((await at(['node', 'src/main.js'], cwd, DATE)).output.trim(), 'src/main.js');
});

test('a missing command is an error, not a failed run', async () => {
  await assert.rejects(at(['no-such-command-here'], process.cwd(), DATE), { code: 'ENOENT' });
});
