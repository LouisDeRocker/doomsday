import { appendFileSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { main, parseTime } from '../src/cli.js';
import { syncIssue } from './issue.js';

const input = (name) => (process.env[`INPUT_${name}`] ?? '').trim();
const words = (text) => text.split(/\s+/).filter(Boolean);
const folder = process.env.RUNNER_TEMP ?? os.tmpdir();
const json = path.join(folder, 'doomsday.json');
const markdown = path.join(folder, 'doomsday.md');
const html = path.join(folder, 'doomsday.html');

// Only wrap the command in a shell when it needs one, so that reports stay readable.
const command = input('COMMAND');
const commandWords = /[|&;<>$`"'\\*?(){}]/.test(command) ? ['bash', '-c', command] : words(command);

const code = await main([
  ...words(input('PACKS')).flatMap((pack) => ['--pack', pack]),
  ...words(input('OPTIONS')),
  '--json', json, '--markdown', markdown, '--html', html,
  ...(commandWords.length ? ['--', ...commandWords] : []),
]);

if (code === 2) {
  process.exitCode = 2;
} else {
  const result = JSON.parse(readFileSync(json, 'utf8'));
  const next = result.doomsdays[0];
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, readFileSync(markdown));
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `next=${next ? new Date(next.start).toISOString() : ''}\nreport=${html}\n`);
  }
  if (input('ISSUE_WITHIN') !== 'never') {
    const { action, number } = await syncIssue(result, {
      within: parseTime(input('ISSUE_WITHIN') || '90d', 'issue-within'),
      api: process.env.GITHUB_API_URL ?? 'https://api.github.com',
      repository: process.env.GITHUB_REPOSITORY,
      token: input('TOKEN'),
    });
    if (number) console.log(`Issue #${number} ${action}.`);
  }
  // A problem in 2038 should not turn today's build red. --fail-within decides what does.
  process.exitCode = words(input('OPTIONS')).some((word) => word.startsWith('--fail-within')) ? code : 0;
}
