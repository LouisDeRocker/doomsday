import { formatMoment } from '../time.js';
import { caveats, causeIntro, plural, quoteCommand, verdict, whenDetail, whenTitle } from './words.js';

/** A code block that its own contents cannot close. */
function fence(text, language = '') {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((ticks) => ticks.length));
  const ticks = '`'.repeat(longest + 1);
  return `${ticks}${language}\n${text}\n${ticks}`;
}

export function renderMarkdown(result) {
  const parts = [];
  if (!result.doomsdays.length) parts.push(`**${verdict(result)}**`);
  for (const doomsday of result.doomsdays) {
    parts.push(`### ☠ ${whenTitle(doomsday, result)}`, `Breaks ${whenDetail(doomsday, result)}.`, fence(doomsday.headline), causeIntro(doomsday));
    for (const site of doomsday.cause ?? []) parts.push(fence(`${site.file}:${site.line}\n${site.code}`));
    if (doomsday.also.length) {
      parts.push(`Also breaks on:\n${doomsday.also.map((m) => `- ${formatMoment(m.epoch, m.tz)} (${m.label})`).join('\n')}`);
    }
    parts.push(`<details><summary>Output on that date</summary>\n\n${fence(doomsday.output)}\n\n</details>`);
  }
  for (const note of caveats(result)) parts.push(`> ${note}`);
  parts.push(`Tested \`${quoteCommand(result.command).replaceAll('`', "'")}\` on ${plural(result.moments.filter((m) => m.status !== 'skipped').length, 'date')}.`);
  return `${parts.filter(Boolean).join('\n\n')}\n`;
}
