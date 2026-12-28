// Runs Doomsday on examples/shop and turns the real output into the pictures of the README.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const child = spawn(
  process.execPath,
  ['../../bin/doomsday.js', '--from', '2026-12-28T10:00', '--tz', 'Europe/Brussels', '--jobs', '4',
    '--html', '../../docs/report.html', '--badge', '../../docs/badge.svg'],
  { cwd: `${root}/examples/shop`, env: { ...process.env, FORCE_COLOR: '1', CI: 'true' } },
);
let output = '';
for (const stream of [child.stderr, child.stdout]) stream.setEncoding('utf8').on('data', (text) => (output += text));
await new Promise((done) => child.on('close', done));

const CELL = 8.43;
const LINE = 21;
const CLASSES = { 1: 'b', 2: 'd', 31: 'r', 32: 'g', 33: 'y' };
const OFF = { 22: ['b', 'd'], 39: ['r', 'g', 'y'] };
const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

/** Every word gets its own position, so that columns line up in any monospace font. */
function renderLine(line, index) {
  let column = 0;
  const active = new Set();
  const spans = [];
  for (const part of line.split(/(\u001b\[\d+m)/)) {
    const code = /^\u001b\[(\d+)m$/.exec(part)?.[1];
    if (code) {
      if (CLASSES[code]) active.add(CLASSES[code]);
      for (const name of OFF[code] ?? []) active.delete(name);
      continue;
    }
    for (const word of part.matchAll(/\S+/g)) {
      const x = (24 + (column + word.index) * CELL).toFixed(1);
      if (word[0] === '☠') active.add('s'); // wider than one cell in some fonts
      spans.push(`<tspan x="${x}"${active.size ? ` class="${[...active].join(' ')}"` : ''}>${escape(word[0])}</tspan>`);
      active.delete('s');
    }
    column += part.length;
  }
  if (!spans.length) return '';
  const delay = index === 0 ? 0 : 0.7 + index * 0.06;
  return `<text y="${62 + index * LINE}" style="animation-delay:${delay.toFixed(2)}s">${spans.join('')}</text>`;
}

const lines = ['\u001b[1m$ npx doomsday-cli\u001b[22m', ...output.trimEnd().split('\n')];
const height = 62 + lines.length * LINE + 6;
writeFileSync(
  `${root}/docs/demo.svg`,
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 780 ${height}" width="780" role="img" aria-label="Doomsday finds three dates that break an example shop, each with the line that causes it">
<style>
text { font: 14px ui-monospace, SFMono-Regular, Menlo, Consolas, 'DejaVu Sans Mono', monospace; fill: #e6efec; animation: show .01s both; }
.b { font-weight: 700 } .d { fill: #9fb5bd } .r { fill: #ff8078 } .g { fill: #7fd1a0 } .y { fill: #f0c75e } .s { font-size: 10px }
@keyframes show { from { opacity: 0 } to { opacity: 1 } }
@media (prefers-reduced-motion: reduce) { text { animation: none } }
</style>
<rect width="780" height="${height}" rx="8" fill="#17324d"/><rect width="780" height="30" rx="8" fill="#c8202f"/><rect y="20" width="780" height="10" fill="#c8202f"/>
${lines.map(renderLine).filter(Boolean).join('\n')}
</svg>
`,
);
console.log(`docs/demo.svg, docs/report.html and docs/badge.svg are up to date (${lines.length} lines).`);
