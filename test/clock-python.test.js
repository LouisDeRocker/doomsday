import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { at, project } from './helpers.js';

const PYTHON = process.env.PYTHON ?? (process.platform === 'win32' ? 'python' : 'python3');
const has = (module) => spawnSync(PYTHON, ['-c', `import ${module}`]).status === 0;
const skip = !has('sys') && 'python3 not found';
const DATE = '2028-02-29T12:00:00Z';

const evaluate = async (code, options) => {
  const result = await at([PYTHON, 'main.py'], project({ 'main.py': code }), DATE, options);
  assert.equal(result.code, 0, result.output);
  return { ...result, output: result.output.replaceAll('\r\n', '\n') };
};

test('every way to ask for the time is shifted', { skip }, async () => {
  const { output } = await evaluate(`
import time, datetime
from datetime import datetime as dt, date, timezone
print(dt.now().date())
print(dt.now(timezone.utc).date())
print(dt.utcnow().date())
print(dt.today().date())
print(date.today())
print(dt.fromtimestamp(time.time()).date())
print(dt.fromtimestamp(time.time_ns() / 1e9).date())
print(time.strftime('%Y-%m-%d'))
print(time.strftime('%Y-%m-%d', time.localtime()))
print(time.strftime('%Y-%m-%d', time.gmtime()))
print(time.strftime('%Y-%m-%d', time.strptime(time.ctime())))
`);
  const lines = output.split('\n').filter((line) => /^\d/.test(line));
  assert.deepEqual(lines, Array(11).fill('2028-02-29'));
});

test('the time zone is applied', { skip }, async () => {
  const code = 'import datetime, time\nprint(datetime.datetime.now().hour, time.localtime().tm_hour)\n';
  for (const [tz, hour] of [['Asia/Tokyo', 21], ['America/New_York', 7], ['Asia/Kolkata', 17], ['UTC', 12]]) {
    assert.equal((await evaluate(code, { tz })).output.trim(), `${hour} ${hour}`, tz);
  }
});

test('datetime still behaves like datetime', { skip }, async () => {
  const { output } = await evaluate(`
import pickle, copy
from datetime import datetime, date, timedelta
n = datetime.now()
assert type(n) is datetime and isinstance(n, date)
assert pickle.loads(pickle.dumps(n)) == n and copy.copy(n) == n
assert type(n + timedelta(days=1)) is datetime
assert type(date.today()) is date
class Mine(datetime): pass
assert type(Mine.now()) is Mine and Mine.now().year == 2028
assert repr(datetime(2020, 1, 1)) == 'datetime.datetime(2020, 1, 1, 0, 0)'
print('fine')
`);
  assert.match(output, /fine/);
});

test('clock reads are traced and can be pinned', { skip }, async () => {
  const code = 'import datetime\nprint(datetime.date.today().year)\nprint(datetime.datetime.now().year)\n';
  const traced = await evaluate(code, { trace: true });
  assert.deepEqual(traced.sites, ['main.py:2', 'main.py:3']);
  assert.deepEqual(traced.loaded, ['python']);
  const pinned = await evaluate(code, { pins: ['main.py:2'] });
  const year = String(new Date().getFullYear());
  assert.deepEqual(pinned.output.trim().split('\n'), [year, '2028']);
});

test('freezegun keeps control inside its own tests', { skip: skip || (!has('freezegun') && 'freezegun not installed') }, async () => {
  const { output } = await evaluate(`
from datetime import datetime
from freezegun import freeze_time
print(datetime.now().year)
with freeze_time('2012-01-14'):
    import datetime as d
    print(d.datetime.now().year)
print(d.datetime.now().year)
`);
  assert.deepEqual(output.trim().split('\n'), ['2028', '2012', '2028']);
});

test('time-machine takes over while it travels, and only then', { skip: skip || (!has('time_machine') && 'time-machine not installed') }, async () => {
  const { output, conflicts } = await evaluate(`
import datetime, time
import time_machine
year = lambda: (datetime.datetime.now().year, datetime.date.today().year, time.gmtime().tm_year)
print(year())
with time_machine.travel('2012-01-14'):
    print(year())
print(year())
`);
  assert.deepEqual(output.trim().split('\n'), ['(2028, 2028, 2028)', '(2012, 2012, 2012)', '(2028, 2028, 2028)']);
  assert.deepEqual(conflicts, []);
});
