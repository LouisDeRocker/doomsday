import { stripVTControlCharacters } from 'node:util';

const normalise = (line) => line.trim().replace(/\d+/g, '#');
const lines = (output) => stripVTControlCharacters(output).split(/\r?\n/);

const quoted = (text) => /^(['"])(.*)\1$/.exec(text)?.[2] ?? text;

// Most specific first. Each gets a line and the lines after it.
const PATTERNS = [
  (line) => /^E\s+(\S.*)$/.exec(line)?.[1], // pytest
  (line, rest) => /^\s*error: [|>]-?$/.test(line) && rest.find((next) => next.trim()), // TAP, several lines
  (line) => quoted(/^\s*error: (['"].+)$/.exec(line)?.[1]), // TAP, one line
  (line) => /^\s*(?:Uncaught )?((?:\w+\.)*\w*(?:Error|Exception)\b(?: \[\w+\])?: .+)$/.exec(line)?.[1],
  (line) => /^\s*error: (.+)$/i.exec(line)?.[1],
  (line) => /^\s*((?:FAILED|FAIL|not ok|[✖✕×●])\s+.+)$/.exec(line)?.[1],
];

/** The one line that best says what went wrong, ignoring lines a passing run prints as well. */
export function headline(output, passingOutput = '') {
  const usual = new Set(lines(passingOutput).map(normalise));
  const all = lines(output).filter((line) => line.trim());
  const fresh = all.filter((line) => !usual.has(normalise(line)));
  for (const candidates of [fresh, all]) {
    for (const pattern of PATTERNS) {
      for (const [i, line] of candidates.entries()) {
        const found = pattern(line, candidates.slice(i + 1, i + 4));
        if (found) return shorten(found.trim());
      }
    }
  }
  return shorten((fresh.at(-1) ?? all.at(-1))?.trim() ?? 'The command failed without saying why');
}

const shorten = (text) => (text.length > 160 ? `${text.slice(0, 159)}…` : text);

/** The part of the output around the headline. */
export function excerpt(output, title, size = 24) {
  const all = lines(output);
  const needle = title.replace(/…$/, '');
  const index = Math.max(0, all.findIndex((line) => line.includes(needle)));
  return all.slice(Math.max(0, index - 4), index + size).join('\n').trimEnd();
}

/** Two failures with the same message, apart from the numbers in it. */
export const sameFailure = (a, b) => normalise(a) === normalise(b);
