import { formatDuration, formatMoment, wallTime } from '../time.js';
import { caveats, causeIntro, plural, quoteCommand, verdict, whenDetail, whenTitle } from './words.js';

const CODES = { bold: [1, 22], dim: [2, 22], red: [31, 39], green: [32, 39], yellow: [33, 39] };

/** Text styling that can be switched off. */
export const painter = (enabled) =>
  Object.fromEntries(
    Object.entries(CODES).map(([name, [on, off]]) => [name, (text) => (enabled ? `\u001b[${on}m${text}\u001b[${off}m` : text)]),
  );

export function renderTerminal(result, { color = false } = {}) {
  const paint = painter(color);
  const out = [''];
  if (!result.doomsdays.length) out.push(`  ${paint.green('✓')} ${paint.bold(verdict(result))}`, '');

  for (const doomsday of result.doomsdays) {
    out.push(`  ${paint.red('☠')} ${paint.bold(paint.red(whenTitle(doomsday, result)))}  ${whenDetail(doomsday, result)}`);
    out.push(`    ${doomsday.headline}`, '');
    if (causeIntro(doomsday)) out.push(`    ${paint.dim(causeIntro(doomsday))}`);
    for (const site of doomsday.cause ?? []) {
      out.push(`      ${paint.bold(`${site.file}:${site.line}`)}`, `      ${paint.dim('│')} ${site.code}`);
    }
    if (doomsday.also.length) {
      const [next, ...more] = doomsday.also;
      const others = more.length ? `, and ${more.length} more` : '';
      out.push(`    ${paint.dim(`Also breaks on ${formatMoment(next.epoch, next.tz)} (${next.label})${others}`)}`);
    }
    out.push('');
  }
  out.push(...calendar(result, paint), '');
  for (const note of caveats(result)) out.push(`  ${paint.yellow('!')} ${note}`);
  const tested = result.moments.filter((m) => m.status !== 'skipped').length;
  out.push(paint.dim(`  ${quoteCommand(result.command)}: ${plural(tested, 'date')}, ${plural(result.runs, 'run')}, ${formatDuration(result.ms)}`), '');
  return out.join('\n');
}

/** One row per year, one mark per month. */
function calendar(result, paint) {
  const months = new Map();
  for (const { epoch, tz, status } of result.moments) {
    const key = wallTime(epoch, tz).slice(0, 7);
    const worst = ['skipped', 'pass', 'flaky', 'fail'];
    if (worst.indexOf(status) > worst.indexOf(months.get(key) ?? 'skipped')) months.set(key, status);
  }
  if (!months.size) return [];
  const mark = { pass: paint.green('✓'), fail: paint.red('✗'), flaky: paint.yellow('~') };
  const years = [...new Set([...months.keys()].map((key) => key.slice(0, 4)))].sort();
  return [
    paint.dim(`        ${[...'JFMAMJJASOND'].join('  ')}`),
    ...years.map((year) => {
      const cells = Array.from({ length: 12 }, (_, i) => mark[months.get(`${year}-${String(i + 1).padStart(2, '0')}`)] ?? paint.dim('·'));
      return `  ${year}  ${cells.join('  ')}`;
    }),
  ];
}
