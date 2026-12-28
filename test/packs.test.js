import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collectMoments, defaultPacks, loadClock, loadPack } from '../src/load.js';
import packs from '../src/packs/index.js';
import { wallTime } from '../src/time.js';
import { project } from './helpers.js';

const dates = (pack, now, tz = 'UTC') =>
  collectMoments([pack], { now: Date.parse(now), tz }).map((m) => wallTime(m.epoch, m.tz));

test('every pack gives usable future dates, on any day of the year', () => {
  for (const pack of packs) {
    assert.match(pack.name, /^[a-z0-9-]+$/);
    assert.ok(pack.description);
    for (let day = 0; day < 1500; day += 13) {
      const now = Date.UTC(2026, 11, 28, 9) + day * 86_400_000;
      const found = collectMoments([pack], { now, tz: 'Europe/Brussels' });
      assert.ok(found.length >= 1, `${pack.name} has nothing on ${new Date(now).toISOString()}`);
      for (const m of found) assert.ok(m.epoch > now && m.label.length > 3);
    }
  }
});

test('packs pick the right days', async () => {
  const now = '2026-12-28T09:00Z';
  assert.deepEqual(dates(await loadPack('leap-days'), now), [
    '2028-02-28T12:00', '2028-02-29T12:00', '2028-03-01T12:00', '2028-12-31T12:00',
  ]);
  assert.deepEqual(dates(await loadPack('month-ends'), now), [
    '2026-12-31T12:00', '2027-01-01T00:00', '2027-01-31T12:00', '2027-03-31T12:00',
  ]);
  assert.deepEqual(dates(await loadPack('clock-changes'), now, 'Europe/Brussels'), [
    '2027-03-27T12:00', '2027-03-28T01:30', '2027-03-28T03:30',
    '2027-10-30T13:00', '2027-10-31T02:30', '2027-10-31T02:30',
  ]);
  assert.deepEqual(dates(await loadPack('holidays-be'), now).slice(0, 5), [
    '2027-01-01T12:00', '2027-03-29T12:00', '2027-05-01T12:00', '2027-05-06T12:00', '2027-05-17T12:00',
  ]);
  assert.deepEqual(dates(await loadPack('ramadan'), now), ['2027-02-08T12:00', '2027-03-08T12:00', '2027-03-09T12:00']);
});

test('duplicates and dates beyond --until are dropped', () => {
  const pack = (name) => ({ name, moments: () => [{ at: '2027-05-01' }, { at: '2030-05-01' }] });
  const found = collectMoments([pack('a'), pack('b')], {
    now: Date.UTC(2026, 11, 28), tz: 'UTC', until: Date.UTC(2028, 0, 1),
  });
  assert.deepEqual(found.map((m) => [m.pack, m.label]), [['a', '2027-05-01']]);
});

test('packs load from a file and from an installed package', async () => {
  const source = (name) => `export default { name: '${name}', moments: () => [] };`;
  const cwd = project({
    'mine.js': source('mine'),
    'package.json': '{ "type": "module" }',
    'node_modules/doomsday-pack-school/index.mjs': source('school'),
    'node_modules/doomsday-pack-school/package.json': '{ "main": "index.mjs" }',
    'broken.js': 'export default { name: "broken" };',
  });
  assert.equal((await loadPack('./mine.js', cwd)).name, 'mine');
  assert.equal((await loadPack('school', cwd)).name, 'school');
  await assert.rejects(loadPack('./broken.js', cwd), /is not a pack/);
  await assert.rejects(loadPack('./missing.js', cwd), /Cannot find the pack/);
  await assert.rejects(loadPack('nope', cwd), /no pack called "nope".*Built in: expiry/);
  await assert.rejects(loadClock('./mine.js', cwd), /is not a clock/);
});

test('mistakes in a pack name the pack', () => {
  const collect = (moment) => collectMoments([{ name: 'oops', moments: () => [moment] }], { now: 0, tz: 'UTC' });
  assert.throws(() => collect({ at: '2027-02-30' }), /Pack "oops": "2027-02-30" is not a date/);
  assert.throws(() => collect({ at: '2027-02-03', tz: 'Mars/Base' }), /Pack "oops": "Mars\/Base" is not a time zone/);
});

test('optional packs stay out of the default set', () => {
  assert.ok(!defaultPacks().some((pack) => pack.optional));
});
