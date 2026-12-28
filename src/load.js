import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import builtin from './packs/index.js';
import { addDays, clockChanges, isTimeZone, toEpoch, wallTime } from './time.js';

/** Import a pack or clock from a file or an installed npm package. */
async function importExtension(name, cwd, kind) {
  const isFile = /^[./]|\.[cm]?js$/.test(name) || path.isAbsolute(name);
  const require = createRequire(path.join(cwd, 'package.json'));
  const candidates = isFile ? [path.resolve(cwd, name)] : [`doomsday-${kind}-${name}`, name];
  for (const candidate of candidates) {
    let file;
    try {
      file = require.resolve(candidate);
    } catch {
      continue;
    }
    return (await import(pathToFileURL(file).href)).default;
  }
  throw new Error(
    isFile
      ? `Cannot find the ${kind} "${path.resolve(cwd, name)}".`
      : `There is no ${kind} called "${name}", and no installed package doomsday-${kind}-${name} either.` +
        (kind === 'pack' ? ` Built in: ${builtin.map((pack) => pack.name).join(', ')}.` : ''),
  );
}

export async function loadPack(name, cwd = process.cwd()) {
  const pack = builtin.find((candidate) => candidate.name === name) ?? (await importExtension(name, cwd, 'pack'));
  if (!pack?.name || typeof pack.moments !== 'function') {
    throw new Error(`"${name}" is not a pack: it needs \`export default { name, moments() {} }\`.`);
  }
  return pack;
}

export async function loadClock(name, cwd = process.cwd()) {
  const clock = await importExtension(name, cwd, 'clock');
  if (!clock?.name || typeof clock.env !== 'function') {
    throw new Error(`"${name}" is not a clock: it needs \`export default { name, env() {} }\`.`);
  }
  return clock;
}

export const defaultPacks = () => builtin.filter((pack) => !pack.optional);

/** Ask packs for their dates: in the future, sorted, without duplicates. */
export function collectMoments(packs, { now, tz, until = Infinity }) {
  const [today, time] = wallTime(now, tz).split('T');
  const context = { now: new Date(now), tz, today, time, year: Number(today.slice(0, 4)), addDays, clockChanges };
  const moments = new Map();
  for (const pack of packs) {
    for (const { at, label = at, tz: zone = tz } of pack.moments({ ...context })) {
      if (!isTimeZone(zone)) throw new Error(`Pack "${pack.name}": "${zone}" is not a time zone.`);
      let epoch;
      try {
        epoch = toEpoch(at, zone);
      } catch (error) {
        throw new Error(`Pack "${pack.name}": ${error.message}`);
      }
      const key = `${epoch} ${zone}`;
      if (epoch > now && epoch <= until && !moments.has(key)) {
        moments.set(key, { epoch, tz: zone, label, pack: pack.name });
      }
    }
  }
  return [...moments.values()].sort((a, b) => a.epoch - b.epoch);
}
