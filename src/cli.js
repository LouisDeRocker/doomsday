import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { collectMoments, defaultPacks, loadClock, loadPack } from './load.js';
import builtin from './packs/index.js';
import { renderBadge } from './reporters/badge.js';
import { renderHtml } from './reporters/html.js';
import { renderMarkdown } from './reporters/markdown.js';
import { painter, renderTerminal } from './reporters/terminal.js';
import { plural, quoteCommand } from './reporters/words.js';
import { killAll } from './runner.js';
import { ScanError, scan } from './scan.js';
import { DAY, HOUR, MINUTE, formatDuration, formatMoment, isTimeZone, localTimeZone, toEpoch } from './time.js';

const HELP = `
Doomsday runs your tests on the dates that tend to break software, and tells
you which day breaks yours, from what moment, and which line is to blame.

  doomsday [options] [command]     without a command: your npm test or pytest
  doomsday packs                   show the available date packs
  doomsday new-pack <name>         start your own date pack

Dates
  --pack <name|file>    also use this pack (repeat for more)
  --only <name|file>    use only this pack (repeat for more)
  --until <date>        ignore later dates, for example 2030-01-01
  --tz <zone>           time zone to test in, for example Europe/Brussels
  --from <date>         pretend that today is another day
  --list                show the dates and stop

Running
  --jobs <n>            runs at the same time (default 1; only if your tests allow it)
  --time-limit <time>   stop after 90s, 10m or 1h, and report what is known
  --no-blame            do not look for the cause
  --clock <file>        add a clock for another language

Reports
  --html <file>         calendar page to share
  --badge <file>        SVG badge for a README
  --markdown <file>     for an issue or a pull request
  --json <file>         everything, for your own tools
  --fail-within <time>  only exit with 1 if it breaks within, for example, 90d

Exit codes: 0 nothing breaks, 1 something breaks, 2 could not test.
`;

const VALUES = ['pack', 'only', 'until', 'tz', 'from', 'jobs', 'time-limit', 'clock', 'html', 'badge', 'markdown', 'json', 'fail-within'];
const SWITCHES = ['list', 'no-blame', 'help', 'version'];
const REPEATED = new Set(['pack', 'only', 'clock']);

class UsageError extends Error {}

/** Options come first; the first word that is not an option starts the command. */
export function parseArguments(argv) {
  const options = { pack: [], only: [], clock: [] };
  let i = 0;
  for (; i < argv.length; i++) {
    const argument = { '-h': '--help', '-v': '--version' }[argv[i]] ?? argv[i];
    if (argument === '--') {
      i++;
      break;
    }
    if (!argument.startsWith('-')) break;
    const [, name, , inline] = /^--([a-z-]+)(=(.*))?$/s.exec(argument) ?? [];
    if (SWITCHES.includes(name) && inline === undefined) {
      options[name] = true;
    } else if (VALUES.includes(name)) {
      const value = inline ?? argv[++i];
      if (value === undefined || value === '') throw new UsageError(`--${name} needs a value.`);
      if (REPEATED.has(name)) options[name].push(value);
      else options[name] = value;
    } else {
      throw new UsageError(`Unknown option ${argument}. See doomsday --help.`);
    }
  }
  return { options, command: argv.slice(i) };
}

export function parseTime(text, option) {
  const match = /^(\d+(?:\.\d+)?)(s|m|h|d)$/.exec(text);
  if (!match) throw new UsageError(`--${option} needs a time such as 90s, 10m, 1h or 30d, not "${text}".`);
  return Number(match[1]) * { s: 1000, m: MINUTE, h: HOUR, d: DAY }[match[2]];
}

/** What would you have typed yourself? */
export function guessCommand(cwd) {
  const manifest = path.join(cwd, 'package.json');
  if (existsSync(manifest)) {
    const script = JSON.parse(readFileSync(manifest, 'utf8')).scripts?.test;
    if (script && !script.includes('no test specified')) return ['npm', 'test'];
  }
  if (['pytest.ini', 'pyproject.toml', 'setup.cfg', 'tox.ini', 'conftest.py'].some((file) => existsSync(path.join(cwd, file)))) {
    return [process.platform === 'win32' ? 'python' : 'python3', '-m', 'pytest'];
  }
  return null;
}

function newPack(name, cwd) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name ?? '')) {
    throw new UsageError('Give the pack a name of lowercase letters, digits and dashes: doomsday new-pack school-years');
  }
  const file = path.join(cwd, `${name}.mjs`);
  if (existsSync(file)) throw new UsageError(`${name}.mjs already exists.`);
  writeFileSync(
    file,
    `export default {
  name: '${name}',
  description: 'Say in one line which dates these are',

  // Return the moments worth testing. Dates in the past are skipped for you.
  // You also get: now, today, time, tz, addDays(date, days) and clockChanges(tz, from, count).
  moments({ year }) {
    return [
      { at: \`\${year + 1}-09-01T08:00\`, label: 'First school day' },
      { at: \`\${year + 1}-06-30T12:00\`, label: 'Last school day', tz: 'Europe/Brussels' },
    ];
  },
};
`,
  );
  return `Created ${name}.mjs. Try it with:\n\n  doomsday --only ./${name}.mjs --list\n`;
}

/** One line of progress that keeps rewriting itself. Quiet when nobody is watching. */
function progress(stream) {
  const live = stream.isTTY && !process.env.CI;
  const write = (text) => live && stream.write(`\r\u001b[K${text.slice(0, (stream.columns ?? 80) - 1)}`);
  return {
    clear: () => live && stream.write('\r\u001b[K'),
    onEvent(event) {
      const where = event.moment && formatMoment(event.moment.epoch, event.moment.tz);
      if (event.type === 'baseline') write(`  Running ${quoteCommand(event.command)} as it is today`);
      if (event.type === 'scan') {
        const { ms } = event.baseline;
        if (live) this.clear();
        stream.write(
          `  Passes today in ${formatDuration(ms)}. Trying ${plural(event.moments.length, 'date')}, about ${formatDuration(ms * event.moments.length)} if nothing breaks.\n`,
        );
      }
      if (event.type === 'moment') write(`  ${event.done}/${event.total}  ${where}  ${event.moment.label}`);
      if (event.type === 'confirm') write(`  Failed on ${where}, trying that again`);
      if (event.type === 'narrow') write(`  Looking for the moment it starts: ${event.doomsday.headline}`);
      if (event.type === 'blame') write(`  Looking for the line that causes it: ${event.doomsday.headline}`);
      if (event.type === 'underneath') write(`  Checking ${where} with that problem out of the way`);
    },
  };
}

function save(file, contents, cwd) {
  const target = path.resolve(cwd, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, contents);
}

export async function main(argv, { cwd = process.cwd(), stdout = process.stdout, stderr = process.stderr } = {}) {
  const color = Boolean(stdout.isTTY && !process.env.NO_COLOR) || Boolean(process.env.FORCE_COLOR);
  const paint = painter(color);
  const say = (text) => stdout.write(`${text}\n`);
  const status = progress(stderr);
  const interrupt = (signal) => {
    killAll();
    status.clear();
    process.exit(signal === 'SIGINT' ? 130 : 143);
  };
  process.once('SIGINT', interrupt).once('SIGTERM', interrupt);

  try {
    const { options, command: words } = parseArguments(argv);
    if (options.help) return say(HELP), 0;
    if (options.version) {
      return say(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version), 0;
    }
    if (words[0] === 'new-pack') return say(newPack(words[1], cwd)), 0;
    if (words[0] === 'packs' && words.length === 1) {
      const width = Math.max(...builtin.map((pack) => pack.name.length));
      for (const pack of builtin) say(`  ${pack.name.padEnd(width)}  ${pack.description}${pack.optional ? ` (add with --pack ${pack.name})` : ''}`);
      return 0;
    }

    const tz = options.tz ?? localTimeZone();
    if (!isTimeZone(tz)) throw new UsageError(`"${tz}" is not a time zone. Use a name such as Europe/Brussels.`);
    const from = options.from ? toEpoch(options.from, tz) : null;
    const until = options.until ? toEpoch(options.until, tz) : Infinity;
    const jobs = Number(options.jobs ?? 1);
    if (!Number.isInteger(jobs) || jobs < 1) throw new UsageError('--jobs needs a whole number of 1 or more.');
    const timeLimit = options['time-limit'] ? parseTime(options['time-limit'], 'time-limit') : Infinity;
    const failWithin = options['fail-within'] ? parseTime(options['fail-within'], 'fail-within') : Infinity;

    const load = (names) => Promise.all(names.map((name) => loadPack(name, cwd)));
    const packs = [...(options.only.length ? await load(options.only) : defaultPacks()), ...(await load(options.pack))];
    const clocks = await Promise.all(options.clock.map((name) => loadClock(name, cwd)));

    if (options.list) {
      for (const m of collectMoments(packs, { now: from ?? Date.now(), tz, until })) {
        say(`  ${formatMoment(m.epoch, m.tz).padEnd(18)}  ${m.label}${m.tz === tz ? '' : paint.dim(`  ${m.tz}`)}`);
      }
      return 0;
    }

    const command = words.length ? words : guessCommand(cwd);
    if (!command) throw new UsageError('No tests found here. Say what to run, for example: doomsday npm run check');

    const result = await scan({
      command, cwd, packs, clocks, tz, from, until, jobs, timeLimit,
      blame: !options['no-blame'],
      onEvent: (event) => status.onEvent(event),
    });
    status.clear();
    say(renderTerminal(result, { color }));
    if (options.html) save(options.html, renderHtml(result), cwd);
    if (options.badge) save(options.badge, renderBadge(result), cwd);
    if (options.markdown) save(options.markdown, renderMarkdown(result), cwd);
    if (options.json) save(options.json, `${JSON.stringify(result, null, 2)}\n`, cwd);
    return result.doomsdays.some((d) => d.start - result.now <= failWithin) ? 1 : 0;
  } catch (error) {
    status.clear();
    if (error instanceof ScanError) {
      if (error.output.trim()) stderr.write(`${error.output.trimEnd().split('\n').slice(-40).join('\n')}\n\n`);
      const advice = {
        'baseline-failed': 'Get it to pass today first, then ask about other days.',
        'no-clock': 'Doomsday can shift time in Node.js and Python. For other languages, see --clock and docs/writing-clocks.md.',
      }[error.code];
      stderr.write(`${error.message}\n${advice}\n`);
    } else if (error.code === 'ENOENT' && error.syscall?.startsWith('spawn')) {
      stderr.write(`Cannot run "${error.path}". Is it installed?\n`);
    } else {
      // Mistakes in options and packs explain themselves. Anything else is a bug worth a stack trace.
      const expected = error instanceof UsageError || /is not a|Cannot find|There is no/.test(error.message);
      stderr.write(`${expected ? error.message : error.stack}\n`);
    }
    return 2;
  } finally {
    process.off('SIGINT', interrupt).off('SIGTERM', interrupt);
  }
}
