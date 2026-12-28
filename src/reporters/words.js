import { countdown, formatDate, formatMoment, wallTime } from '../time.js';

/** Wording shared by all reports. */

export const quoteCommand = (command) =>
  command.map((part) => (/^[\w@%+=:,./-]+$/.test(part) ? part : `'${part.replaceAll("'", `'\\''`)}'`)).join(' ');

export const plural = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;

export const zoneNote = (doomsday, result) => (doomsday.tz === result.tz ? '' : ` in ${doomsday.tz}`);

export function whenTitle(doomsday, result) {
  if (doomsday.kind === 'time-zone') return `Today, in ${doomsday.tz}`;
  return `${doomsday.exact ? '' : 'By '}${formatMoment(doomsday.start, doomsday.tz)}${zoneNote(doomsday, result)}`;
}

/** 'in 76 days, and on every later date that was tested' */
export function whenDetail(doomsday, result) {
  if (doomsday.kind === 'time-zone') return 'the date does not matter';
  const until = doomsday.recovers
    ? `, fine again by ${formatDate(wallTime(doomsday.recovers, doomsday.tz).slice(0, 10))}`
    : doomsday.lasting
      ? ', and on every later date that was tested'
      : '';
  return countdown(doomsday.start, result.now, result.tz) + until;
}

export function causeIntro(doomsday) {
  if (doomsday.kind === 'time-zone') return 'The clock is not the cause here: the same moment passes in your own time zone.';
  if (doomsday.search === 'skipped') return '';
  if (doomsday.search === 'untraceable') return 'Doomsday could not see which code asked for the time.';
  if (doomsday.search === 'unexplained') {
    return 'No clock read explains this. Look for a time zone or a fixed date in the failing code.';
  }
  const kinds = new Set(doomsday.cause.map((site) => site.kind));
  const lines = doomsday.cause.length === 1 ? 'this line gets' : 'these lines get';
  const base = `It passes as soon as ${lines} today's date:`;
  return kinds.size === 1 && kinds.has('test') ? `Only the test breaks, not your software. ${base}` : base;
}

export function verdict(result) {
  const tested = result.moments.filter((m) => m.status !== 'skipped');
  const last = tested.at(-1);
  if (!last) return 'No dates were tested.';
  return `Nothing breaks on the ${tested.length === 1 ? 'one date' : `${tested.length} dates`} tested, up to ${formatDate(wallTime(last.epoch, last.tz).slice(0, 10))}.`;
}

/** Things the reader should know before trusting the answer. */
export function caveats(result) {
  const count = (status) => result.moments.filter((m) => m.status === status).length;
  const notes = [];
  if (count('skipped')) notes.push(`Not tested, because the time limit ran out: ${plural(count('skipped'), 'date')}.`);
  if (count('flaky')) notes.push(`Failed once and then passed: ${plural(count('flaky'), 'date')}. That points to a flaky test, not to a date.`);
  if (result.conflicts.length) notes.push(`This version of ${result.conflicts.join(', ')} switches the shifted clock off, so results for Python may be wrong.`);
  if (result.platform === 'win32' && result.clocks.includes('python')) {
    notes.push('On Windows, Python cannot see the clocks change during a run. Check those dates on Linux or macOS.');
  }
  return notes;
}
