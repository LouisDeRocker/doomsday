import { accessSync, constants } from 'node:fs';
import path from 'node:path';

/**
 * How to start a command. Easy everywhere except on Windows, where npm, npx and most
 * other tools are .cmd files: only cmd.exe can start those, with quoting rules of its own.
 *
 * @returns {{ file: string, args: string[], options: object }}
 */
export function startable([file, ...args], { cwd, env, platform = process.platform }) {
  if (platform !== 'win32') return { file, args, options: { detached: true } };

  const found = findOnWindows(file, cwd, env);
  if (!found) throw Object.assign(new Error(`spawn ${file} ENOENT`), { code: 'ENOENT', syscall: `spawn ${file}`, path: file });
  if (/\.(exe|com)$/i.test(found)) return { file: found, args, options: { windowsHide: true } };

  const line = [escapeMeta(found), ...args.map((arg) => escapeMeta(escapeMeta(quote(arg))))].join(' ');
  return {
    file: env.ComSpec ?? env.COMSPEC ?? 'cmd.exe',
    args: ['/d', '/s', '/c', `"${line}"`],
    options: { windowsHide: true, windowsVerbatimArguments: true },
  };
}

function findOnWindows(file, cwd, env) {
  const get = (name) => Object.entries(env).find(([key]) => key.toUpperCase() === name)?.[1] ?? '';
  const extensions = (get('PATHEXT') || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean);
  const names = path.win32.extname(file) ? [file, ...extensions.map((e) => file + e)] : extensions.map((e) => file + e);
  const folders = /[\\/]/.test(file) ? [cwd] : get('PATH').split(';').filter(Boolean);
  for (const folder of folders) {
    for (const name of names) {
      const candidate = path.resolve(cwd, folder, name);
      try {
        accessSync(candidate, constants.F_OK);
        return candidate;
      } catch {
        // Try the next one.
      }
    }
  }
  return null;
}

// The rules of the C runtime for quotes, then those of cmd.exe for special characters. Special
// characters are escaped twice, because a .cmd file passes its arguments through cmd.exe again.
const quote = (arg) => `"${arg.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, '$1$1')}"`;
const escapeMeta = (text) => text.replace(/[()\][%!^"`<>&|;, *?]/g, '^$&');
