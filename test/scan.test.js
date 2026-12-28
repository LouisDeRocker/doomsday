import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findCause, kindOf } from '../src/blame.js';
import { headline } from '../src/output.js';
import { scan } from '../src/scan.js';

const NOW = Date.parse('2026-12-28T10:00Z');
const iso = (epoch) => new Date(epoch).toISOString().slice(0, 16);
const pack = (...dates) => ({ name: 'p', moments: () => dates.map((d) => (typeof d === 'string' ? { at: d } : d)) });

/**
 * A pretend program. `bugs` maps a clock read to a function that says whether the
 * program breaks when that line sees a given time.
 */
function world(bugs, { sites = Object.keys(bugs), calls = [] } = {}) {
  return async ({ epoch, tz, pins, trace, base }) => {
    calls.push({ epoch, tz, pins, trace });
    const broken = Object.entries(bugs).find(([site, bug]) => bug(new Date(pins.includes(site) ? base : epoch), tz));
    return {
      ok: !broken,
      output: broken ? `Error: ${broken[0]} broke` : 'ok',
      ms: 100,
      loaded: ['node'],
      conflicts: [],
      sites: trace ? sites : [],
    };
  };
}
const scanWorld = (bugs, dates, options = {}) =>
  scan({ command: ['x'], packs: [pack(...dates)], from: NOW, tz: 'UTC', run: world(bugs, options), ...options });

test('an expiry date is found to the minute, with its cause', async () => {
  const calls = [];
  const { doomsdays } = await scanWorld(
    { 'src/coupon.js:42': (d) => d >= new Date('2027-03-14T09:17Z') },
    ['2027-01-01', '2027-06-01', '2028-01-01'],
    { calls, sites: ['src/a.js:1', 'src/coupon.js:42', 'test/x.test.js:3', 'node_modules/y/z.js:1'] },
  );
  assert.equal(doomsdays.length, 1);
  const [d] = doomsdays;
  assert.equal(iso(d.start), '2027-03-14T09:17');
  assert.ok(d.exact && d.lasting && d.recovers === null);
  assert.deepEqual(d.cause.map((c) => [c.file, c.line, c.kind]), [['src/coupon.js', 42, 'app']]);
  assert.ok(calls.length < 40, `${calls.length} runs`);
});

test('a bug on one day knows when it is over', async () => {
  const { doomsdays } = await scanWorld(
    { 'a.js:1': (d) => d.toISOString().slice(5, 10) === '02-29' },
    ['2028-02-28', '2028-02-29T12:00', '2028-03-01', '2032-02-29T12:00'],
  );
  assert.equal(doomsdays.length, 1);
  assert.equal(iso(doomsdays[0].start), '2028-02-29T00:00');
  assert.equal(iso(doomsdays[0].recovers), '2028-03-01T00:00');
  assert.deepEqual(doomsdays[0].also.map((m) => iso(m.epoch)), ['2032-02-29T12:00']);
  assert.equal(doomsdays[0].lasting, false);
});

test('an early problem does not hide a later one', async () => {
  const { doomsdays } = await scanWorld(
    {
      'coupon.js:4': (d) => d >= new Date('2027-03-14T09:00Z'),
      'renew.js:9': (d) => d.toISOString().slice(5, 10) === '02-29',
    },
    ['2027-01-01', '2027-06-01', '2028-02-28', '2028-02-29T12:00', '2028-03-01'],
  );
  assert.deepEqual(doomsdays.map((d) => [iso(d.start), d.cause[0].file]), [
    ['2027-03-14T09:00', 'coupon.js'],
    ['2028-02-29T00:00', 'renew.js'],
  ]);
});

test('two problems on the same tested date keep their own cause', async () => {
  const { doomsdays } = await scanWorld(
    {
      'coupon.js:4': (d) => d >= new Date('2027-03-14T09:00Z'),
      'remind.js:2': (d) => d.toISOString().slice(0, 10) === '2027-03-27',
    },
    ['2027-01-01', '2027-03-27T12:00', '2027-04-01', '2028-01-01'],
  );
  assert.deepEqual(
    doomsdays.map((d) => [iso(d.start), d.cause.map((c) => c.file).join(), d.lasting, d.recovers && iso(d.recovers)]),
    [
      ['2027-03-14T09:00', 'coupon.js', true, null],
      ['2027-03-27T00:00', 'remind.js', false, '2027-04-01T00:00'],
    ],
  );
});

test('a failure that needs two clock reads is blamed on both', async () => {
  const late = (epoch, pins, site) => !pins.includes(site) && epoch > NOW + 1000;
  const run = async ({ epoch, pins }) => {
    const ok = !(late(epoch, pins, 'a.js:1') || late(epoch, pins, 'b.js:1'));
    return { ok, output: ok ? '' : 'Error: x', ms: 1, loaded: ['node'], conflicts: [], sites: ['a.js:1', 'c.js:1', 'b.js:1'] };
  };
  const { doomsdays } = await scan({ command: ['x'], packs: [pack('2027-01-01')], from: NOW, tz: 'UTC', run });
  assert.deepEqual(doomsdays[0].cause.map((c) => c.file).sort(), ['a.js', 'b.js']);
});

test('a time zone problem is not called a date problem', async () => {
  const { doomsdays } = await scanWorld({ 'a.js:1': (_, tz) => tz === 'Asia/Tokyo' }, [
    { at: '2027-01-01', tz: 'Asia/Tokyo' },
    { at: '2027-02-01', tz: 'Asia/Tokyo' },
    '2027-03-01',
  ]);
  assert.equal(doomsdays.length, 1);
  assert.equal(doomsdays[0].kind, 'time-zone');
  assert.equal(doomsdays[0].start, NOW);
});

test('without a cause, the same message is one problem and another message is another', async () => {
  const run = async ({ epoch, tz }) => {
    const year = new Date(epoch).getUTCFullYear();
    return { ok: year < 2030, output: `Error: ${year < 2035 ? 'first' : 'second'} ${year}`, ms: 1, loaded: ['node'], conflicts: [], sites: [], tz };
  };
  const { doomsdays } = await scan({
    command: ['x'], packs: [pack('2029-01-01', '2031-01-01', '2032-01-01', '2036-01-01')], from: NOW, tz: 'UTC', run,
  });
  assert.deepEqual(
    doomsdays.map((d) => [iso(d.start), d.headline, d.cause]),
    [['2030-01-01T00:00', 'Error: first 2030', null], ['2035-01-01T00:00', 'Error: second 2035', null]],
  );
});

test('a test that fails now and then is flaky, not a doomsday', async () => {
  let count = 0;
  const run = async () => ({ ok: ++count !== 2, output: '', ms: 1, loaded: ['node'], conflicts: [], sites: [] });
  const { doomsdays, moments } = await scan({ command: ['x'], packs: [pack('2027-01-01', '2027-02-01')], from: NOW, tz: 'UTC', run });
  assert.deepEqual(doomsdays, []);
  assert.deepEqual(moments.map((m) => m.status), ['flaky', 'pass']);
});

test('it stops when the command already fails, or when the clock has no effect', async () => {
  const run = (result) => async () => ({ ok: true, output: 'boom', ms: 1, loaded: [], conflicts: [], sites: [], ...result });
  const attempt = (result) => scan({ command: ['x'], packs: [pack('2027-01-01')], from: NOW, tz: 'UTC', run: run(result) });
  await assert.rejects(attempt({ ok: false }), { code: 'baseline-failed', output: 'boom' });
  await assert.rejects(attempt({}), { code: 'no-clock' });
});

test('a time limit gives an incomplete answer instead of none', async () => {
  const run = async ({ epoch }) => {
    await new Promise((done) => setTimeout(done, 20));
    return { ok: epoch < NOW + 1000, output: 'Error: x', ms: 20, loaded: ['node'], conflicts: [], sites: ['a.js:1'] };
  };
  const dates = Array.from({ length: 28 }, (_, i) => `2027-02-${String(i + 1).padStart(2, '0')}`);
  const result = await scan({ command: ['x'], packs: [pack(...dates)], from: NOW, tz: 'UTC', run, timeLimit: 150 });
  assert.equal(result.complete, false);
  assert.ok(result.moments.some((m) => m.status === 'skipped'));
  assert.equal(result.doomsdays[0].exact, false);
});

test('blame prefers application code and never lists more than needed', async () => {
  const sites = ['test/a.test.js:1', 'src/a.js:1', 'src/b.js:2', 'node_modules/x/i.js:1'];
  assert.deepEqual(await findCause(sites, async (s) => s.includes('src/b.js:2') || s.includes('test/a.test.js:1')), ['src/b.js:2']);
  assert.deepEqual(await findCause(sites, async (s) => s.includes('node_modules/x/i.js:1')), ['node_modules/x/i.js:1']);
  assert.equal(await findCause(sites, async () => false), null);
  assert.equal(await findCause([], async () => true), null);
  assert.deepEqual(
    ['src/a.js:1', 'src/a.test.ts:1', 'tests/test_a.py:3', 'src/latest.js:1', '../x/y.js:2', 'venv/lib/site-packages/a.py:1'].map(kindOf),
    ['app', 'test', 'test', 'app', 'dependency', 'dependency'],
  );
});

test('the headline is the message that matters', () => {
  assert.equal(headline('> a\n\nE       AssertionError: assert 1 == 2\nFAILED x', ''), 'AssertionError: assert 1 == 2');
  assert.equal(
    headline('Error: harmless 12\n\u001b[31mAssertionError [ERR_ASSERTION]: coupon expired\u001b[0m\n  at x', 'Error: harmless 7'),
    'AssertionError [ERR_ASSERTION]: coupon expired',
  );
  assert.equal(headline("  error: |-\n    the coupon is gone\n    \n    50 !== 40\n  code: 'ERR'"), 'the coupon is gone');
  assert.equal(headline("  error: 'the coupon is gone'\n"), 'the coupon is gone');
  assert.equal(headline('ok\nall gone wrong', 'ok'), 'all gone wrong');
  assert.match(headline('', ''), /without saying why/);
});
