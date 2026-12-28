import assert from 'node:assert/strict';
import { test } from 'node:test';
import { at, project } from './helpers.js';

const DATE = '2028-02-29T12:00:00Z';
const evaluate = async (code, options) => {
  const result = await at(['node', '--input-type=module', '-e', code], process.cwd(), DATE, options);
  assert.equal(result.code, 0, result.output);
  return result.output.trim();
};

test('every way to ask for the time is shifted', async () => {
  const output = await evaluate(`
    console.log(new Date().toISOString().slice(0, 10));
    console.log(new Date(Date.now()).toISOString().slice(0, 10));
    console.log(Date().slice(0, 15));
    console.log(new Intl.DateTimeFormat('en-GB').format());
    console.log(new Intl.DateTimeFormat('en-GB').formatToParts().map((p) => p.value).join(''));
  `);
  assert.deepEqual(output.split('\n'), ['2028-02-29', '2028-02-29', 'Tue Feb 29 2028', '29/02/2028', '29/02/2028']);
});

test('Date still behaves like Date', async () => {
  const output = await evaluate(`
    import { statSync } from 'node:fs';
    import { types } from 'node:util';
    class Mine extends Date { shout() { return 'hi ' + this.getUTCFullYear(); } }
    console.log(JSON.stringify([
      Date.name, Date.length, new Date(0).getTime(), new Date(2020, 0, 1) instanceof Date,
      statSync('.').mtime instanceof Date, types.isDate(new Date()), new Date().constructor === Date,
      new Mine().shout(), new Mine() instanceof Mine, Date.UTC(1970, 0, 2), Date.parse('1970-01-02T00:00Z'),
      structuredClone(new Date(5)) instanceof Date, String(new Date(NaN)),
    ]));
  `);
  assert.deepEqual(JSON.parse(output), [
    'Date', 7, 0, true, true, true, true, 'hi 2028', true, 86400000, 86400000, true, 'Invalid Date',
  ]);
});

test('time keeps running and timers keep working', async () => {
  const output = await evaluate(`
    const start = Date.now();
    await new Promise((done) => setTimeout(done, 50));
    const passed = Date.now() - start;
    console.log(passed >= 45 && passed < 5000);
  `);
  assert.equal(output, 'true');
});

test('child processes, workers and new vm contexts are shifted too', async () => {
  const output = await evaluate(`
    import { execFileSync } from 'node:child_process';
    import { Worker } from 'node:worker_threads';
    import vm, { createContext } from 'node:vm';
    console.log(execFileSync('node', ['-p', 'new Date().getFullYear()']).toString().trim());
    console.log(vm.runInContext('new Date().getFullYear()', createContext()));
    new Worker('console.log(new Date().getFullYear())', { eval: true });
  `);
  assert.deepEqual(output.split('\n'), ['2028', '2028', '2028']);
});

test('the time zone is applied', async () => {
  assert.equal(await evaluate('console.log(new Date().getHours())', { tz: 'Asia/Tokyo' }), '21');
});

test('clock reads are traced to project code, through dependencies', async () => {
  const cwd = project({
    'node_modules/dep/index.js': 'exports.expired = (t) => Date.now() > t;',
    'src/a b.js': "const { expired } = require('dep');\n\nexports.check = () => expired(0);\n",
    'main.mjs': "import a from './src/a b.js';\na.check();\nnew Date();\nnew Date(0);\n",
  });
  const { sites, loaded } = await at(['node', 'main.mjs'], cwd, DATE, { trace: true });
  assert.deepEqual(sites.sort(), ['main.mjs:3', 'src/a b.js:3']);
  assert.deepEqual(loaded, ['node']);
});

test('a pinned clock read gets the real time, others do not', async () => {
  const cwd = project({ 'main.js': 'console.log(new Date().getFullYear());\nconsole.log(new Date().getFullYear());\n' });
  const { output } = await at(['node', 'main.js'], cwd, '2050-06-01', { pins: ['main.js:1'] });
  assert.deepEqual(output.trim().split('\n'), [String(new Date().getFullYear()), '2050']);
});

test('existing NODE_OPTIONS are kept', async () => {
  const previous = process.env.NODE_OPTIONS;
  process.env.NODE_OPTIONS = [previous, '--stack-trace-limit=7'].filter(Boolean).join(' ');
  try {
    assert.equal(await evaluate('console.log(Error.stackTraceLimit, new Date().getFullYear())'), '7 2028');
  } finally {
    if (previous === undefined) delete process.env.NODE_OPTIONS;
    else process.env.NODE_OPTIONS = previous;
  }
});
