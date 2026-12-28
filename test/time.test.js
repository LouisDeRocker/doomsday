import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clockChanges, countdown, formatDuration, formatMoment, offsetAt, toEpoch, wallTime } from '../src/time.js';

const iso = (epoch) => new Date(epoch).toISOString().slice(0, 16);

test('wall time and back, in odd time zones and around clock changes', () => {
  for (const tz of ['UTC', 'Europe/Brussels', 'America/New_York', 'Asia/Kolkata', 'Pacific/Kiritimati', 'Australia/Lord_Howe']) {
    for (let epoch = Date.UTC(2028, 0, 1); epoch < Date.UTC(2029, 0, 1); epoch += 7 * 3_600_000) {
      const wall = wallTime(epoch, tz);
      assert.equal(wallTime(toEpoch(wall, tz), tz), wall, `${tz} ${wall}`);
    }
  }
  assert.equal(iso(toEpoch('2028-02-29', 'Asia/Tokyo')), '2028-02-28T15:00');
  assert.equal(iso(toEpoch('2028-07-01T12:00', 'Europe/Brussels')), '2028-07-01T10:00');
  assert.equal(iso(toEpoch('2028-07-01T12:00Z', 'Europe/Brussels')), '2028-07-01T12:00');
  assert.equal(offsetAt(Date.UTC(2028, 0, 1), 'Asia/Kolkata'), 330);
});

test('a time that a clock change skips moves forward', () => {
  assert.equal(wallTime(toEpoch('2028-03-26T02:30', 'Europe/Brussels'), 'Europe/Brussels'), '2028-03-26T03:30');
});

test('dates that do not exist are refused', () => {
  for (const text of ['2027-02-29', '2027-02-31T12:00', '2027-13-01', 'tomorrow', '', '14/03/2027', undefined]) {
    assert.throws(() => toEpoch(text, 'UTC'), /is not a date/, String(text));
  }
});

test('clock changes are found to the minute', () => {
  const found = clockChanges('Europe/Brussels', Date.UTC(2028, 0, 1), 2);
  assert.deepEqual(found.map((c) => [iso(c.epoch), c.forward]), [['2028-03-26T01:00', true], ['2028-10-29T01:00', false]]);
  assert.deepEqual(clockChanges('UTC', Date.UTC(2028, 0, 1)), []);
});

test('dates read well', () => {
  const now = Date.UTC(2026, 11, 28, 10);
  assert.equal(formatMoment(Date.UTC(2027, 2, 14, 9), 'UTC'), '14 Mar 2027, 09:00');
  assert.equal(countdown(Date.UTC(2027, 2, 14, 9), now, 'UTC'), 'in 76 days');
  assert.equal(countdown(Date.UTC(2026, 11, 29, 1), now, 'UTC'), 'tomorrow');
  assert.equal(countdown(Date.UTC(2026, 11, 28, 23), now, 'UTC'), 'today');
  assert.equal(countdown(now, now, 'UTC'), 'now');
  assert.deepEqual([300, 1234, 45_000, 200_000, 9_000_000].map(formatDuration), ['300 ms', '1.2 s', '45 s', '3 min', '2.5 h']);
});
