import { existsSync } from 'node:fs';

// Shifts time for programs that use the system's C library: Ruby, PHP, Perl, C, shell scripts.
// Not for Go, which asks the kernel directly, and not needed for Node.js and Python.
//
//   sudo apt install libfaketime
//   doomsday --clock ./libfaketime.js -- bundle exec rspec

const library = [
  '/usr/lib/x86_64-linux-gnu/faketime/libfaketime.so.1',
  '/usr/lib/aarch64-linux-gnu/faketime/libfaketime.so.1',
].find((file) => existsSync(file));

export default {
  name: 'libfaketime',
  // It cannot tell Doomsday that it was loaded, nor who read the clock.
  silent: true,
  env({ epoch }) {
    if (!library) throw new Error('Cannot find libfaketime. Install it with: sudo apt install libfaketime');
    const seconds = Math.round((epoch - Date.now()) / 1000);
    return { LD_PRELOAD: library, FAKETIME: `${seconds < 0 ? '' : '+'}${seconds}`, FAKETIME_DONT_FAKE_MONOTONIC: '1' };
  },
};
