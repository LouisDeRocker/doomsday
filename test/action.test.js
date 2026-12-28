import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { project } from './helpers.js';

const script = fileURLToPath(new URL('../action/run.js', import.meta.url));

/** Run the action against a pretend GitHub. */
async function runAction(source, { open = [], inputs = {}, status = 200 } = {}) {
  const calls = [];
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => (body += chunk)).on('end', () => {
      calls.push({ call: `${request.method} ${request.url.split('?')[0]}`, body: body && JSON.parse(body), token: request.headers.authorization });
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(request.method === 'GET' ? open : { number: 7 }));
    });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const cwd = project({ 'check.js': source });
  const env = {
    ...process.env,
    GITHUB_API_URL: `http://127.0.0.1:${server.address().port}`,
    GITHUB_REPOSITORY: 'me/app',
    GITHUB_STEP_SUMMARY: path.join(cwd, 'summary.md'),
    GITHUB_OUTPUT: path.join(cwd, 'output.txt'),
    RUNNER_TEMP: cwd,
    INPUT_COMMAND: 'node check.js',
    INPUT_OPTIONS: '--from 2026-12-28 --tz UTC --only expiry --jobs 4',
    INPUT_TOKEN: 'abc',
    ...inputs,
  };
  const { code, stderr } = await new Promise((done) =>
    execFile(process.execPath, [script], { cwd, env }, (error, stdout, stderr) => done({ code: error?.code ?? 0, stdout, stderr })),
  );
  server.close();
  const read = (file) => readFileSync(path.join(cwd, file), 'utf8');
  return { code, stderr, calls, read };
}

const breaksOn = (date) => `if (new Date() >= new Date('${date}')) throw new Error('expired');`;

test('the action opens, updates and closes one issue', { concurrency: true }, async () => {
  const [opened, updated, far, closed, off] = await Promise.all([
    runAction(breaksOn('2027-02-01')),
    runAction(breaksOn('2027-02-01'), { open: [{ number: 3 }] }),
    runAction(breaksOn('2028-02-01')),
    runAction('new Date()', { open: [{ number: 3 }] }),
    runAction(breaksOn('2027-02-01'), { inputs: { INPUT_ISSUE_WITHIN: 'never' } }),
  ]);
  assert.deepEqual(opened.calls.map((c) => c.call), ['GET /repos/me/app/issues', 'POST /repos/me/app/issues']);
  assert.equal(opened.calls[1].body.title, 'Tests will break: 1 Feb 2027, 00:00');
  assert.deepEqual(opened.calls[1].body.labels, ['doomsday']);
  assert.equal(opened.calls[1].token, 'Bearer abc');
  assert.match(opened.read('summary.md'), /1 Feb 2027/);
  assert.match(opened.read('output.txt'), /next=2027-02-01T00:00:00.000Z\nreport=.*doomsday\.html/);
  assert.equal(opened.code, 0);
  assert.deepEqual(updated.calls.map((c) => c.call), ['GET /repos/me/app/issues', 'PATCH /repos/me/app/issues/3']);
  assert.deepEqual(far.calls.map((c) => c.call), ['GET /repos/me/app/issues']);
  assert.equal(closed.calls.at(-1).body.state, 'closed');
  assert.deepEqual(off.calls, []);
});

test('the action explains a missing permission, and fails when nothing could be tested', { concurrency: true }, async () => {
  const [forbidden, broken] = await Promise.all([
    runAction(breaksOn('2027-02-01'), { status: 403 }),
    runAction('process.exit(1)'),
  ]);
  assert.notEqual(forbidden.code, 0);
  assert.match(forbidden.stderr, /issues: write/);
  assert.equal(broken.code, 2);
});
