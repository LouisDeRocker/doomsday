import { DAY, formatDate, wallTime } from '../time.js';

/** Text and colour. Weeks, not days, so that a badge refreshed once a week stays right. */
function message(result) {
  const [next] = result.doomsdays;
  if (!next) {
    const last = result.moments.filter((m) => m.status !== 'skipped').at(-1);
    return [last ? `none until ${wallTime(last.epoch, last.tz).slice(0, 4)}` : 'unknown', last ? '#2f7d4f' : '#6b7280'];
  }
  if (next.kind === 'time-zone') return [`broken in ${next.tz.split('/').at(-1).replaceAll('_', ' ')}`, '#c8202f'];
  const date = formatDate(wallTime(next.start, next.tz).slice(0, 10));
  const days = Math.round((next.start - result.now) / DAY);
  if (days < 14) return [`${date} (${days <= 0 ? 'now' : days === 1 ? '1 day' : `${days} days`})`, '#c8202f'];
  if (days < 365) return [`${date} (${Math.floor(days / 7)} weeks)`, days < 60 ? '#c8202f' : '#b45309'];
  return [date, '#8a6d00'];
}

const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

export function renderBadge(result) {
  const [text, color] = message(result);
  const label = 'doomsday';
  const width = (string) => Math.round(string.length * 6.6) + 14;
  const [left, right] = [width(label), width(text)];
  const total = left + right;
  const words = (string, x, size) =>
    `<text x="${x + size / 2}" y="14" textLength="${size - 14}" lengthAdjust="spacingAndGlyphs">${escape(string)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${total}" height="20" role="img" aria-label="${label}: ${escape(text)}">
<title>${label}: ${escape(text)}</title>
<clipPath id="r"><rect width="${total}" height="20" rx="3"/></clipPath>
<g clip-path="url(#r)"><rect width="${left}" height="20" fill="#3b4252"/><rect x="${left}" width="${right}" height="20" fill="${color}"/></g>
<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">${words(label, 0, left)}${words(text, left, right)}</g>
</svg>
`;
}
