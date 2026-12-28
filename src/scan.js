import { describeSite, findCause } from './blame.js';
import node from './clocks/node.js';
import python from './clocks/python.js';
import { collectMoments, defaultPacks } from './load.js';
import { excerpt, headline, sameFailure } from './output.js';
import { run as runCommand } from './runner.js';
import { DAY, MINUTE, localTimeZone, toEpoch, wallTime } from './time.js';

export const defaultClocks = [node, python];

const MIN_TIMEOUT = 30_000;

/** The command cannot be judged. `code` is 'baseline-failed' or 'no-clock'. */
export class ScanError extends Error {
  constructor(code, message, output = '') {
    super(message);
    this.code = code;
    this.output = output;
  }
}

class OutOfTime extends Error {}

const ignoreOutOfTime = (error) => {
  if (!(error instanceof OutOfTime)) throw error;
};

/**
 * Run `command` on many dates and explain every date that breaks it.
 *
 * @param {object} options
 * @param {string[]} options.command
 * @param {string} [options.cwd]
 * @param {Array} [options.packs]      Where the dates come from.
 * @param {Array} [options.clocks]     Extra clocks, on top of Node.js and Python.
 * @param {string} [options.tz]        Time zone, your own by default.
 * @param {number|null} [options.from] Pretend this is the present (epoch ms).
 * @param {number} [options.until]     Ignore dates after this (epoch ms).
 * @param {number} [options.jobs]      Runs at the same time while scanning.
 * @param {number} [options.timeLimit] Milliseconds, for everything together.
 * @param {boolean} [options.blame]    Look for the cause.
 * @param {(event: object) => void} [options.onEvent]
 */
export async function scan({
  command,
  cwd = process.cwd(),
  packs = defaultPacks(),
  clocks = [],
  tz = localTimeZone(),
  from = null,
  until = Infinity,
  jobs = 1,
  timeLimit = Infinity,
  blame = true,
  onEvent = () => {},
  run = runCommand,
}) {
  const started = performance.now();
  const now = from ?? Date.now();
  let runs = 0;
  let timeout = 0;

  const at = async (epoch, zone, { pins = [], trace = false } = {}) => {
    if (performance.now() - started > timeLimit) throw new OutOfTime();
    runs++;
    return run({ command, cwd, epoch, tz: zone, clocks: [...defaultClocks, ...clocks], pins, base: from, trace, timeout });
  };

  // 1. Baseline
  const moments = collectMoments(packs, { now, tz, until }).map((moment) => ({ ...moment, status: 'skipped' }));
  onEvent({ type: 'baseline', command });
  const baseline = await at(from, tz);
  if (!baseline.ok) {
    throw new ScanError('baseline-failed', 'The command already fails today, so there is nothing to compare with.', baseline.output);
  }
  if (!baseline.loaded.length && !clocks.some((clock) => clock.silent)) {
    throw new ScanError('no-clock', 'The command passed, but no process in it used a clock that Doomsday can shift.', baseline.output);
  }
  timeout = Math.max(MIN_TIMEOUT, baseline.ms * 5);
  onEvent({ type: 'scan', moments, baseline });

  const pool = async (items, work) => {
    const queue = [...items];
    const worker = async () => {
      for (let item; (item = queue.shift()); ) await work(item);
    };
    await Promise.all(Array.from({ length: Math.max(1, jobs) }, worker));
  };

  // 2. Scan
  let done = 0;
  await pool(moments, async (moment) => {
    moment.result = await at(moment.epoch, moment.tz);
    moment.status = moment.result.ok ? 'pass' : 'fail';
    onEvent({ type: 'moment', moment, done: ++done, total: moments.length });
  }).catch(ignoreOutOfTime);

  // A failure has to happen twice, and the second time without other runs next to it.
  for (const moment of moments.filter((m) => m.status === 'fail')) {
    onEvent({ type: 'confirm', moment });
    const again = await at(moment.epoch, moment.tz).catch(ignoreOutOfTime);
    if (again?.ok) moment.status = 'flaky';
  }

  // 3 to 5. Narrow down, blame, look underneath
  const tested = moments.filter((m) => m.status === 'pass' || m.status === 'fail');
  const doomsdays = [];
  const pins = []; // clock reads whose problem has been found already
  const passesToday = new Map([[tz, true]]);
  const unexplained = []; // messages of problems that could not be taken out of the way
  let failing = tested.filter((m) => m.status === 'fail'); // with those reads out of the way
  const isNew = (result) =>
    !result.ok && !unexplained.some((message) => sameFailure(headline(result.output, baseline.output), message));

  while (failing.length) {
    const [first] = failing;
    const sameZone = tested.filter((m) => m.tz === first.tz);
    const later = sameZone.filter((m) => m.epoch > first.epoch);
    const recovers = later.find((m) => !failing.includes(m))?.epoch ?? null;
    const doomsday = {
      kind: 'date',
      start: first.epoch,
      exact: false,
      tz: first.tz,
      label: first.label,
      pack: first.pack,
      headline: '',
      output: '',
      cause: null,
      search: 'skipped', // or 'found', 'unexplained' (no clock read is to blame) or 'untraceable'
      recovers,
      lasting: recovers === null && later.length > 0,
      also: [],
    };
    const describe = (result) => {
      doomsday.headline = result.timedOut
        ? `Still running after ${Math.round(timeout / 1000)} seconds, so it was stopped`
        : headline(result.output, baseline.output);
      doomsday.output = excerpt(result.output, doomsday.headline);
    };
    describe(first.result);
    doomsdays.push(doomsday);

    let explained = null;
    try {
      if (!passesToday.has(first.tz)) passesToday.set(first.tz, (await at(from, first.tz, { pins })).ok);
      if (!passesToday.get(first.tz)) {
        Object.assign(doomsday, { kind: 'time-zone', start: now, exact: true, recovers: null, lasting: false });
      } else {
        onEvent({ type: 'narrow', doomsday });
        const earlier = sameZone.filter((m) => m.epoch < first.epoch); // all fine, or they would be first
        const fails = async (epoch) => isNew(await at(epoch, first.tz, { pins }));
        Object.assign(doomsday, await findStart({ low: earlier.at(-1)?.epoch ?? now, high: first.epoch, tz: first.tz, fails }));

        if (blame) {
          onEvent({ type: 'blame', doomsday });
          // Look at the very start: by the tested date, a second problem may have joined in.
          let epoch = doomsday.start;
          let traced = await at(epoch, first.tz, { pins, trace: true });
          if (!isNew(traced)) {
            epoch = first.epoch;
            traced = await at(epoch, first.tz, { pins, trace: true });
          } else {
            describe(traced);
          }
          const sites = traced.sites.filter((site) => !pins.includes(site));
          const cause = await findCause(sites, async (some) => (await at(epoch, first.tz, { pins: [...pins, ...some] })).ok);
          doomsday.search = cause ? 'found' : sites.length ? 'unexplained' : 'untraceable';
          if (cause) {
            doomsday.cause = await Promise.all(cause.map((site) => describeSite(site, cwd)));
            pins.push(...cause);
            const fine = [];
            await pool(failing, async (moment) => {
              onEvent({ type: 'underneath', moment });
              const result = await at(moment.epoch, moment.tz, { pins });
              if (result.ok) fine.push(moment);
              else moment.result = result;
            });
            explained = failing.filter((m) => fine.includes(m));
          }
        }
      }
    } catch (error) {
      ignoreOutOfTime(error);
    }
    // Without a proven cause, the same message is the best sign that it is the same problem.
    if (!explained) {
      explained = failing.filter((m) => m === first || sameFailure(headline(m.result.output, baseline.output), doomsday.headline));
      unexplained.push(doomsday.headline);
    }
    doomsday.also = explained
      .filter((m) => m !== first && (m.tz !== first.tz || (doomsday.recovers !== null && m.epoch > doomsday.recovers)))
      .map(({ epoch, tz: zone, label }) => ({ epoch, tz: zone, label }));
    failing = failing.filter((m) => !explained.includes(m));
  }

  return {
    version: 1,
    command,
    now,
    tz,
    platform: process.platform,
    runs,
    ms: Math.round(performance.now() - started),
    complete: moments.every((m) => m.status !== 'skipped'),
    clocks: [...baseline.loaded, ...clocks.filter((clock) => clock.silent).map((clock) => clock.name)],
    conflicts: baseline.conflicts,
    doomsdays: doomsdays.sort((a, b) => a.start - b.start),
    moments: moments.map(({ result, ...moment }) => moment),
  };
}

/** Bisect between a moment that passes and one that fails, to the minute. */
async function findStart({ low, high, tz, fails }) {
  let exact = false;
  const move = async (middle) => {
    if (await fails(middle)) high = middle;
    else low = middle;
  };
  const bisect = async (size) => {
    while (high - low > size) {
      const middle = Math.floor((low + high) / 2 / MINUTE) * MINUTE;
      if (middle <= low) break;
      await move(middle);
    }
  };
  try {
    await bisect(DAY);
    // Most things break at midnight, here or in UTC. Trying that first saves about eight runs.
    const midnights = [toEpoch(wallTime(high, tz).slice(0, 10), tz), Math.floor(high / DAY) * DAY];
    for (const midnight of new Set(midnights)) {
      if (midnight > low && midnight < high) await move(midnight);
      if (midnight === high && high - MINUTE > low) await move(high - MINUTE);
    }
    await bisect(MINUTE);
    exact = true;
  } catch (error) {
    ignoreOutOfTime(error);
  }
  return { start: high, exact };
}
