import { fileURLToPath } from 'node:url';

const hook = fileURLToPath(new URL('./node-hook.cjs', import.meta.url));

/** Shifts time in Node.js and everything built on it: Jest, Vitest, Mocha, ts-node... */
export default {
  name: 'node',
  env({ env }) {
    const option = `--require "${hook.replace(/[\\"]/g, '\\$&')}"`;
    return { NODE_OPTIONS: [env.NODE_OPTIONS, option].filter(Boolean).join(' ') };
  },
};
