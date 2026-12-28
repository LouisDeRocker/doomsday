import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { guessCommand, main, parseArguments, parseTime } from '../src/cli.js';
import { renderBadge } from '../src/reporters/badge.js';
import { renderHtml } from '../src/reporters/html.js';
import { renderMarkdown } from '../src/reporters/markdown.js';
import { project } from './helpers.js';

const cli = async (cwd, ...argv) => {
  const out = { stdout: '', stderr: '' };
  const stream = (name) => ({ write: (text) => (out[name] += text) });
  const code = await main(argv, { cwd, stdout: stream('stdout'), stderr: stream('stderr') });
  return { code, ...out };
};

describe('command line', { concurrency: 4 }, () => {
  test('options end where the command begins', () => {
    assert.deepEqual(parseArguments(['--jobs', '4', 'npm', 'test', '--', '--jobs', '9']), {
      options: { pack: [], only: [], clock: [], jobs: '4' },
      command: ['npm', 'test', '--', '--jobs', '9'],
    });
    assert.deepEqual(parseArguments(['--pack=a', '--pack', 'b', '--', '--odd']).options.pack, ['a', 'b']);
    assert.deepEqual(parseArguments(['--', '--odd']).command, ['--odd']);
    assert.throws(() => parseArguments(['--nope']), /Unknown option --nope/);
    assert.throws(() => parseArguments(['--html']), /--html needs a value/);
    assert.equal(parseTime('1.5h', 'x'), 5_400_000);
    assert.throws(() => parseTime('5', 'time-limit'), /--time-limit needs a time/);
  });

  test('the test command is guessed', () => {
    const scripts = (test) => project({ 'package.json': JSON.stringify({ scripts: { test } }) });
    assert.deepEqual(guessCommand(scripts('vitest')), ['npm', 'test']);
    assert.equal(guessCommand(scripts('echo "Error: no test specified" && exit 1')), null);
    assert.deepEqual(guessCommand(project({ 'pyproject.toml': '' })).slice(1), ['-m', 'pytest']);
    assert.equal(guessCommand(project({})), null);
  });

  test('a problem is found, reported and written to every format', async () => {
    const cwd = project({
      'check.js': "const now = new Date();\nif (now >= new Date('2027-03-14T09:00Z')) throw new Error('<b>licence</b> expired');\n",
    });
    const { code, stdout } = await cli(
      cwd, '--from', '2026-12-28T10:00', '--tz', 'UTC', '--only', 'expiry', '--jobs', '4',
      '--html', 'out/r.html', '--json', 'out/r.json', '--badge', 'out/b.svg', '--markdown', 'out/r.md', 'node', 'check.js',
    );
    assert.equal(code, 1);
    assert.match(stdout, /☠ 14 Mar 2027, 09:00 {2}in 76 days, and on every later date/);
    assert.match(stdout, /licence<\/b> expired/);
    assert.match(stdout, /check\.js:1\n\s+│ const now = new Date\(\);/);
    const read = (file) => readFileSync(path.join(cwd, 'out', file), 'utf8');
    const result = JSON.parse(read('r.json'));
    assert.equal(result.doomsdays[0].cause[0].file, 'check.js');
    assert.match(read('r.html'), /&lt;b&gt;licence&lt;\/b&gt; expired/);
    assert.doesNotMatch(read('r.html'), /<b>licence/);
    assert.match(read('b.svg'), /14 Mar 2027 \(10 weeks\)/);
    assert.match(read('r.md'), /### ☠ 14 Mar 2027, 09:00/);
  });

  test('the example shop breaks on leap day, through its own npm test', async () => {
    const shop = fileURLToPath(new URL('../examples/shop', import.meta.url));
    const { code, stdout } = await cli(shop, '--from', '2027-06-01', '--tz', 'UTC', '--only', 'leap-days', '--jobs', '2');
    // The coupon has expired by then, so the shop cannot be judged from there.
    assert.equal(code, 2);
    assert.equal(stdout, '');
    const report = await cli(shop, '--from', '2026-12-28', '--tz', 'UTC', '--only', 'leap-days', '--jobs', '2');
    assert.equal(report.code, 1);
    assert.match(report.stdout, /src\/coupons\.js:7/);
    assert.match(report.stdout, /29 Feb 2028, 00:00[\s\S]*src\/subscriptions\.js:2/);
  });

  test('--fail-within only fails for problems that are near', async () => {
    const cwd = project({ 'check.js': "if (new Date() >= new Date('2027-03-14T09:00Z')) process.exit(1);\n" });
    const run = (within) =>
      cli(cwd, '--from', '2026-12-28', '--tz', 'UTC', '--only', 'expiry', '--no-blame', '--fail-within', within, 'node', 'check.js');
    assert.deepEqual((await Promise.all([run('30d'), run('90d')])).map((r) => r.code), [0, 1]);
    assert.doesNotMatch((await run('90d')).stdout, /explains|could not see/);
  });

  test('all clear says up to which date', async () => {
    const { code, stdout } = await cli(project({}), '--from', '2026-12-28', '--tz', 'UTC', '--only', 'leap-days', 'node', '-e', 'new Date()');
    assert.equal(code, 0);
    assert.match(stdout, /Nothing breaks on the 4 dates tested, up to 31 Dec 2028\./);
  });

  test('it refuses to judge what it cannot test', async () => {
    const attempts = await Promise.all([
      cli(project({})),
      cli(project({ 'quiet.cmd': '@exit /b 0', quiet: '' }), ...(process.platform === 'win32' ? ['.\\quiet.cmd'] : ['true'])),
      cli(project({}), 'node', '-e', 'console.log("already broken"); process.exit(3)'),
      cli(project({}), 'no-such-command-here'),
      cli(project({}), '--tz', 'Mars', 'node'),
      cli(project({}), '--from', '2027-02-30', 'node'),
      cli(project({}), '--jobs', '0', 'node'),
    ]);
    assert.deepEqual(attempts.map((a) => a.code), attempts.map(() => 2));
    const expected = [
      /No tests found here/, /no process in it used a clock/, /already broken[\s\S]*already fails today/, /Is it installed\?/,
      /"Mars" is not a time zone/, /"2027-02-30" is not a date/, /--jobs needs a whole number/,
    ];
    expected.forEach((pattern, i) => assert.match(attempts[i].stderr, pattern));
    for (const { stderr } of attempts) assert.doesNotMatch(stderr, /\n\s+at /);
  });

  test('a new pack works right away', async () => {
    const cwd = project({});
    assert.equal((await cli(cwd, 'new-pack', 'school')).code, 0);
    assert.ok(existsSync(path.join(cwd, 'school.mjs')));
    const { code, stdout } = await cli(cwd, '--only', './school.mjs', '--from', '2026-12-28', '--tz', 'UTC', '--list');
    assert.equal(code, 0);
    assert.match(stdout, /1 Sep 2027, 08:00 +First school day/);
    assert.match((await cli(cwd, 'new-pack', 'school')).stderr, /already exists/);
    assert.match((await cli(cwd, 'new-pack', '../x')).stderr, /lowercase letters/);
  });

  test('help, version and packs', async () => {
    assert.match((await cli('.', '--help')).stdout, /--time-limit/);
    assert.match((await cli('.', '--version')).stdout, /^\d+\.\d+\.\d+\n$/);
    assert.match((await cli('.', 'packs')).stdout, /ramadan .*add with --pack ramadan/);
  });
});

test('reports cope with every kind of result', () => {
  const now = Date.UTC(2026, 11, 28);
  const base = { version: 1, command: ['npm', 'test'], now, tz: 'UTC', runs: 1, ms: 1, complete: true, clocks: ['node'], conflicts: [], doomsdays: [], moments: [] };
  const moment = (status) => ({ epoch: now + 1e9, tz: 'Asia/Tokyo', label: '`x` <y>', pack: 'p', status });
  const zone = {
    kind: 'time-zone', start: now, exact: true, tz: 'America/Los_Angeles', label: 'l', pack: 'p', headline: '```', output: '````\nx',
    cause: null, search: 'skipped', recovers: null, lasting: false, also: [{ epoch: now + 2e9, tz: 'UTC', label: 'z' }],
  };
  for (const result of [
    base,
    { ...base, moments: ['pass', 'skipped', 'flaky', 'fail'].map(moment), complete: false, conflicts: ['time-machine'] },
    { ...base, doomsdays: [zone], moments: [moment('fail')] },
  ]) {
    for (const text of [renderHtml(result), renderMarkdown(result), renderBadge(result)]) {
      assert.doesNotMatch(text.replace(/base64,[^)]*/, ''), /undefined|NaN|Invalid/);
    }
  }
  assert.match(renderBadge({ ...base, doomsdays: [zone] }), /broken in Los Angeles/);
  assert.match(renderMarkdown({ ...base, doomsdays: [zone] }), /`````\n````\nx\n`````/);
});
