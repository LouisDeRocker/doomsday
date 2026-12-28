export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

const formatters = new Map();
function formatter(tz) {
  if (!formatters.has(tz)) {
    formatters.set(
      tz,
      new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }),
    );
  }
  return formatters.get(tz);
}

export function isTimeZone(tz) {
  try {
    formatter(tz);
    return true;
  } catch {
    return false;
  }
}

export const localTimeZone = () => process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

/** What a wall clock in `tz` shows: '2028-02-29T12:00'. */
export function wallTime(epoch, tz) {
  const p = Object.fromEntries(formatter(tz).formatToParts(epoch).map(({ type, value }) => [type, value]));
  return `${p.year.padStart(4, '0')}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** Minutes ahead of UTC. */
export const offsetAt = (epoch, tz) =>
  (Date.parse(`${wallTime(epoch, tz)}Z`) - Math.floor(epoch / MINUTE) * MINUTE) / MINUTE;

/** '2028-02-29' or '2028-02-29T12:00' on the wall clock of `tz`, or an absolute time ending in Z or +01:00. */
export function toEpoch(text, tz) {
  const match = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/.exec(text);
  const absolute = match?.[4];
  const asUtc = match ? Date.parse(absolute ? text : `${match[1] ? text : `${text}T00:00`}Z`) : NaN;
  // Date.parse accepts 31 February in some notations and moves on to March.
  if (Number.isNaN(asUtc) || (!absolute && new Date(asUtc).toISOString().slice(0, 10) !== text.slice(0, 10))) {
    throw new Error(`"${text}" is not a date. Use 2028-02-29, 2028-02-29T12:00 or 2028-02-29T12:00Z.`);
  }
  if (absolute) return asUtc;
  // Two guesses are enough: one for each side of a clock change.
  const first = asUtc - offsetAt(asUtc, tz) * MINUTE;
  const second = asUtc - offsetAt(first, tz) * MINUTE;
  if (offsetAt(second, tz) === offsetAt(first, tz)) return second;
  return Math.max(first, second); // A time that the clock change skips: move forward, like Date does.
}

export const addDays = (date, days) => new Date(Date.parse(`${date}T00:00Z`) + days * DAY).toISOString().slice(0, 10);

/** The next times the clocks change in `tz`, at most a few years ahead. */
export function clockChanges(tz, from, count = 2) {
  const changes = [];
  let low = from;
  while (changes.length < count && low < from + 3 * 366 * DAY) {
    const high = low + 7 * DAY;
    if (offsetAt(low, tz) !== offsetAt(high, tz)) {
      let [before, after] = [low, high];
      while (after - before > MINUTE) {
        const middle = Math.floor((before + after) / 2 / MINUTE) * MINUTE;
        if (offsetAt(middle, tz) === offsetAt(low, tz)) before = middle;
        else after = middle;
      }
      changes.push({ epoch: after, forward: offsetAt(after, tz) > offsetAt(low, tz) });
    }
    low = high;
  }
  return changes;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** '14 Mar 2027, 09:00' */
export function formatMoment(epoch, tz) {
  const [date, time] = wallTime(epoch, tz).split('T');
  return `${formatDate(date)}, ${time}`;
}

export function formatDate(date) {
  const [year, month, day] = date.split('-').map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

/** 'in 76 days', counted in calendar days on the wall clock of `tz`. */
export function countdown(epoch, now, tz) {
  const day = (at) => Date.parse(`${wallTime(at, tz).slice(0, 10)}T00:00Z`);
  const days = Math.round((day(epoch) - day(now)) / DAY);
  if (epoch <= now) return 'now';
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  return `in ${days.toLocaleString('en-US')} days`;
}

export function formatDuration(ms) {
  if (ms < 950) return `${Math.max(1, Math.round(ms))} ms`;
  if (ms < 90_000) return `${(ms / 1000).toFixed(ms < 9950 ? 1 : 0)} s`;
  const minutes = Math.round(ms / MINUTE);
  return minutes < 90 ? `${minutes} min` : `${(minutes / 60).toFixed(1)} h`;
}
