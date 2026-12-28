import { readFile } from 'node:fs/promises';
import path from 'node:path';

const TEST_FILE = /(^|\/)(__tests__|tests?|specs?)\/|[._-](test|spec)\.\w+$|(^|\/)(test_[^/]*|conftest)\.py$/i;

export function kindOf(site) {
  if (/^(\.\.\/|\/|[a-z]:)/i.test(site) || /(^|\/)(node_modules|site-packages|dist-packages)\//.test(site)) return 'dependency';
  return TEST_FILE.test(site.replace(/:\d+$/, '')) ? 'test' : 'app';
}

/** Add the source line to a "file:line" clock read. */
export async function describeSite(site, cwd) {
  const [, file, line] = /^(.*):(\d+)$/.exec(site);
  const source = await readFile(path.resolve(cwd, file), 'utf8').catch(() => '');
  return { file, line: Number(line), kind: kindOf(site), code: source.split('\n')[line - 1]?.trim() ?? '' };
}

/**
 * Find the smallest set of clock reads that explains a failure.
 *
 * `passesWith(sites)` runs the command on the failing date while only `sites` get
 * the real time. If that turns the run green, those reads are the cause.
 *
 * @param {string[]} sites
 * @param {(sites: string[]) => Promise<boolean>} passesWith
 * @returns {Promise<string[]|null>} null when no set of clock reads explains it
 */
export async function findCause(sites, passesWith) {
  // Tests first, so that application code is what remains when either would do.
  const own = [...sites.filter((s) => kindOf(s) === 'test'), ...sites.filter((s) => kindOf(s) === 'app')];
  const everything = [...sites.filter((s) => kindOf(s) === 'dependency'), ...own];
  let cause = null;
  for (const candidates of [own, everything]) {
    if (candidates.length && (await passesWith(candidates))) {
      cause = candidates;
      break;
    }
    if (own.length === everything.length) break;
  }
  if (!cause) return null;

  // Leave out ever smaller chunks for as long as the rest still explains it (delta debugging).
  let size = Math.ceil(cause.length / 2);
  while (cause.length > 1) {
    let reduced = false;
    for (let start = 0; start < cause.length && cause.length > 1; ) {
      const rest = [...cause.slice(0, start), ...cause.slice(start + size)];
      if (rest.length && (await passesWith(rest))) {
        cause = rest;
        reduced = true;
      } else {
        start += size;
      }
    }
    if (size === 1 && !reduced) break;
    if (size > 1) size = Math.ceil(size / 2);
  }
  return cause;
}
