import path from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = fileURLToPath(new URL('./python', import.meta.url));

/** Shifts time in Python: pytest, unittest, Django and plain scripts. */
export default {
  name: 'python',
  env({ env }) {
    return { PYTHONPATH: [directory, env.PYTHONPATH].filter(Boolean).join(path.delimiter) };
  },
};
