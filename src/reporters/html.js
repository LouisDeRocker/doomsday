import { readFileSync } from 'node:fs';
import { formatDate, formatDuration, formatMoment, wallTime } from '../time.js';
import { caveats, causeIntro, plural, quoteCommand, verdict, whenDetail, whenTitle, zoneNote } from './words.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const STATUS = { pass: 'fine', fail: 'breaks', flaky: 'flaky', skipped: 'not tested' };

const escape = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** A page of a tear-off calendar. Red is reserved for days that break. */
function sheet(epoch, tz, { red, small = false }) {
  const date = wallTime(epoch, tz).slice(0, 10);
  const [year, month, day] = date.split('-').map(Number);
  const weekday = WEEKDAYS[new Date(`${date}T00:00Z`).getUTCDay()];
  return `<div class="sheet${red ? ' red' : ''}${small ? ' small' : ''}" aria-hidden="true">
    <span class="month">${MONTHS[month - 1]} ${year}</span><span class="day">${day}</span><span class="weekday">${weekday}</span>
  </div>`;
}

function hero(result) {
  const [next] = result.doomsdays;
  if (!next) {
    const last = result.moments.filter((m) => m.status !== 'skipped').at(-1);
    return `<header>${last ? sheet(last.epoch, last.tz, { red: false }) : ''}
      <div><h1>No doomsday in sight</h1><p class="lead">${escape(verdict(result))}</p></div></header>`;
  }
  const title =
    next.kind === 'time-zone'
      ? `This is already broken in ${escape(next.tz.split('/').at(-1).replaceAll('_', ' '))}`
      : `This breaks <span data-countdown="${next.start}">${escape(whenDetail({ ...next, recovers: null, lasting: false }, result))}</span>`;
  const others = result.doomsdays.length - 1;
  return `<header>${sheet(next.start, next.tz, { red: true })}
    <div><h1>${title}</h1>
    <p class="lead">${escape(next.headline)}</p>
    ${others ? `<p>${others === 1 ? 'One more problem is' : `${others} more problems are`} waiting behind it.</p>` : ''}</div></header>`;
}

function calendar(result) {
  const cells = new Map();
  for (const moment of result.moments) {
    const [year, month, day] = wallTime(moment.epoch, moment.tz).slice(0, 10).split('-').map(Number);
    const key = `${year}-${month}`;
    if (!cells.has(key)) cells.set(key, new Map());
    const days = cells.get(key);
    days.set(day, [...(days.get(day) ?? []), moment]);
  }
  const years = [...new Set([...cells.keys()].map((key) => Number(key.split('-')[0])))].sort();
  const day = ([number, moments]) => {
    const status = ['fail', 'flaky', 'pass', 'skipped'].find((s) => moments.some((m) => m.status === s));
    const note = moments
      .map((m) => `${wallTime(m.epoch, m.tz).slice(11)}${m.tz === result.tz ? '' : ` ${m.tz}`}: ${m.label} (${STATUS[m.status]})`)
      .join('\n');
    return `<button class="${status}" data-note="${escape(note)}" aria-label="${number}, ${STATUS[status]}. ${escape(note)}">${number}</button>`;
  };
  return `<section aria-labelledby="dates"><h2 id="dates">Every date that was tried</h2>
  <p>Red days break, struck out days are fine. Point at a day to see why it was picked.</p>
  <div class="scroll"><table><thead><tr><th scope="col">Year</th>${MONTHS.map((m) => `<th scope="col">${m.slice(0, 3)}</th>`).join('')}</tr></thead><tbody>
  ${years
    .map(
      (year) =>
        `<tr><th scope="row">${year}</th>${MONTHS.map((_, i) => {
          const days = cells.get(`${year}-${i + 1}`);
          return `<td>${days ? [...days].sort((a, b) => a[0] - b[0]).map(day).join('') : ''}</td>`;
        }).join('')}</tr>`,
    )
    .join('\n')}
  </tbody></table></div></section>`;
}

function problem(doomsday, result) {
  const cause = (doomsday.cause ?? [])
    .map((site) => `<figure><figcaption>${escape(site.file)}, line ${site.line}</figcaption><pre><code>${escape(site.code)}</code></pre></figure>`)
    .join('');
  const also = doomsday.also.length
    ? `<p>Also breaks on:</p><ul>${doomsday.also.map((m) => `<li>${escape(formatMoment(m.epoch, m.tz))}${escape(zoneNote(m, result))}: ${escape(m.label)}</li>`).join('')}</ul>`
    : '';
  return `<article>${sheet(doomsday.start, doomsday.tz, { red: true, small: true })}<div>
    <h3>${escape(whenTitle(doomsday, result))}</h3>
    <p>${escape(doomsday.headline)}</p>
    <p class="quiet">Breaks ${escape(whenDetail(doomsday, result))}.</p>
    ${causeIntro(doomsday) && `<p>${escape(causeIntro(doomsday))}</p>`}${cause}${also}
    <details><summary>Show the output on that date</summary><pre>${escape(doomsday.output)}</pre></details>
  </div></article>`;
}

export function renderHtml(result) {
  const font = readFileSync(new URL('./rokkitt-700.woff2', import.meta.url)).toString('base64');
  const notes = caveats(result);
  const tested = result.moments.filter((m) => m.status !== 'skipped').length;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Doomsday report</title>
<style>
@font-face { font-family: Rokkitt; font-weight: 700; src: url(data:font/woff2;base64,${font}) format('woff2'); }
${CSS}
</style>
</head>
<body><main>
${hero(result)}
${result.doomsdays.length ? `<section aria-labelledby="problems"><h2 id="problems">${result.doomsdays.length === 1 ? 'What breaks' : `The ${result.doomsdays.length} things that break`}</h2>${result.doomsdays.map((d) => problem(d, result)).join('\n')}</section>` : ''}
${calendar(result)}
<footer>
${notes.map((note) => `<p><strong>${escape(note)}</strong></p>`).join('')}
<p>Tested <code>${escape(quoteCommand(result.command))}</code> on ${plural(tested, 'date')}, seen from ${escape(formatDate(wallTime(result.now, result.tz).slice(0, 10)))} in ${escape(result.tz)}. It took ${plural(result.runs, 'run')} and ${escape(formatDuration(result.ms))}.</p>
<p>Made with <a href="https://github.com/LouisDeRocker/doomsday">Doomsday</a>.</p>
</footer>
</main>
<div id="note" role="status" hidden></div>
<script>${SCRIPT}</script>
</body></html>
`;
}

const CSS = `
:root { color-scheme: light dark; --wall: #c9dbd6; --ink: #17324d; --quiet: #44596b; --paper: #fff; --print: #17324d; --red: #c8202f; --redtext: #a81523; --line: #9db8b1; --edge: #dfe6e4; }
@media (prefers-color-scheme: dark) { :root { --wall: #16302d; --ink: #e6efec; --quiet: #a9bfb9; --paper: #f4f6f3; --redtext: #ff9a94; --line: #36544f; --edge: #c5cec9; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--wall); color: var(--ink); font: 1.0625rem/1.55 system-ui, sans-serif; }
main { max-width: 68rem; margin: 0 auto; padding: clamp(1.5rem, 5vw, 4.5rem) clamp(1rem, 4vw, 2.5rem); }
h1, h2, h3, .sheet { font-family: Rokkitt, Rockwell, Georgia, serif; font-weight: 700; }
h1 { font-size: clamp(2.5rem, 6.5vw, 4.75rem); line-height: .98; letter-spacing: -.015em; margin: 0 0 1.25rem; text-wrap: balance; }
h2 { font-size: 2rem; line-height: 1.1; margin: 0 0 .5rem; }
h3 { font-size: 1.6rem; line-height: 1.15; margin: 0 0 .4rem; }
p { margin: 0 0 .75rem; max-width: 65ch; overflow-wrap: anywhere; }
.lead { font-size: 1.25rem; }
.quiet, footer { color: var(--quiet); }
section { margin-top: clamp(3rem, 8vw, 5.5rem); }
header { display: grid; grid-template-columns: auto 1fr; gap: clamp(1.5rem, 5vw, 4rem); align-items: center; }
.sheet { width: 17rem; background: var(--paper); color: var(--print); display: grid; justify-items: center; padding: 2.6rem 1rem 1.2rem; position: relative; border-radius: 3px;
  box-shadow: 0 4px 0 -1px var(--edge), 0 5px 0 -1px var(--print), 0 9px 0 -2px var(--edge), 0 10px 0 -2px var(--print), 0 14px 0 -3px var(--edge); }
.sheet::before { content: ''; position: absolute; inset: 0 0 auto; height: 1.5rem; background: var(--print); border-radius: 3px 3px 0 0; }
.month { font-size: 1.6rem; line-height: 1.1; }
.day { font-size: 12.5rem; line-height: .8; padding: .11em 0 .02em; letter-spacing: -.04em; font-variant-numeric: lining-nums; }
.weekday { font-size: 1.5rem; }
.red .day, .red .weekday { color: var(--red); }
.small { width: 8rem; padding: 1.4rem .5rem .6rem; }
.small::before { height: .75rem; }
.small .month { font-size: .95rem; } .small .day { font-size: 5rem; } .small .weekday { font-size: .95rem; }
article { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2rem; align-items: start; margin-top: 2.25rem; }
figure { margin: 0 0 1rem; min-width: 0; }
figcaption { font-weight: 600; }
pre { margin: .25rem 0 0; padding: .7rem .9rem; overflow-x: auto; background: var(--paper); color: var(--print); border-radius: 3px; font: .9rem/1.5 ui-monospace, Menlo, Consolas, monospace; }
summary { cursor: pointer; text-decoration: underline; text-underline-offset: .2em; }
.scroll { overflow-x: auto; margin-top: 1.5rem; }
table { border-collapse: collapse; width: 100%; min-width: 46rem; font-variant-numeric: tabular-nums; }
thead th { font-weight: 500; color: var(--quiet); text-align: left; padding: 0 .3rem .4rem; }
tbody th { font: 700 1.5rem/1 Rokkitt, Rockwell, Georgia, serif; text-align: left; padding: .8rem .75rem .8rem 0; vertical-align: top; }
td { width: 7.4%; padding: .45rem .15rem; vertical-align: top; }
tbody tr { border-top: 1px solid var(--line); }
td button { font: inherit; font-weight: 600; min-width: 1.9rem; height: 1.9rem; padding: 0 .3rem; margin: 1px; border: 0; border-radius: 3px; background: none; color: var(--ink); cursor: default; }
td .pass { text-decoration: line-through; text-decoration-thickness: 1px; color: var(--quiet); font-weight: 400; }
td .fail { background: var(--red); color: #fff; }
td .flaky { outline: 2px dotted var(--redtext); outline-offset: -2px; }
td .skipped { opacity: .55; font-weight: 400; }
:focus-visible { outline: 3px solid var(--ink); outline-offset: 2px; }
#note { position: fixed; z-index: 1; max-width: min(24rem, 90vw); padding: .5rem .75rem; background: var(--print); color: #fff; border-radius: 3px; white-space: pre-line; font-size: .95rem; pointer-events: none; }
a { color: inherit; }
footer { margin-top: 4rem; font-size: 1rem; }
code { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: .92em; }
@media (max-width: 46rem) { header { grid-template-columns: minmax(0, 1fr); } .sheet:not(.small) { width: 13rem; } .sheet:not(.small) .day { font-size: 9rem; } article { grid-template-columns: minmax(0, 1fr); gap: 1.25rem; } }
`;

const SCRIPT = `
const target = document.querySelector('[data-countdown]');
if (target) {
  const midnight = (d) => new Date(d).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(Number(target.dataset.countdown)) - midnight(Date.now())) / 864e5);
  const count = Math.abs(days).toLocaleString('en');
  target.textContent = days > 1 ? 'in ' + count + ' days' : days === 1 ? 'tomorrow' : days === 0 ? 'today' : count + (days === -1 ? ' day ago' : ' days ago');
  if (days < 0) target.parentNode.firstChild.textContent = 'This broke ';
}
const note = document.getElementById('note');
const show = (event) => {
  const button = event.target.closest('[data-note]');
  note.hidden = !button;
  if (!button) return;
  note.textContent = button.dataset.note;
  const box = button.getBoundingClientRect();
  note.style.left = Math.max(8, Math.min(box.left, innerWidth - note.offsetWidth - 8)) + 'px';
  note.style.top = (box.bottom + note.offsetHeight + 14 > innerHeight ? box.top - note.offsetHeight - 6 : box.bottom + 6) + 'px';
};
for (const type of ['pointerover', 'focusin']) addEventListener(type, show);
addEventListener('scroll', () => { note.hidden = true; }, true);
`;
