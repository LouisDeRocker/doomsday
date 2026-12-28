# Contributing

Thank you for wanting to help. There is no build step and there are no
dependencies to install:

```sh
git clone https://github.com/LouisDeRocker/doomsday
cd doomsday
npm test
cd examples/shop && node ../../bin/doomsday.js
```

Some Python tests are skipped until you run `pip install freezegun time-machine`.

## Good first contributions

- **A pack** with dates from your country, religion, sport or profession. Copy
  `src/packs/holidays-be.js`, add it to `src/packs/index.js`, and add a line with
  known dates to `test/packs.test.js`. Set `optional: true` unless nearly every
  project would want these dates.
- **A clock** for another language. See [docs/writing-clocks.md](docs/writing-clocks.md).
- **A test runner whose errors read badly.** Add its output to the headline test in
  `test/scan.test.js` and teach `src/output.js` to read it.
- **Windows.** Nobody has tried it yet.

## A few rules

- No runtime dependencies. This tool loads itself into other people's programs,
  so everyone should be able to read all of it.
- A false alarm is worse than a missed date. When in doubt, say what is not known.
- Behaviour comes with a test. `src/scan.js` can be tested without starting programs:
  see `world()` in `test/scan.test.js`.
- Changed the output? `npm run demo` updates the pictures in the README, except
  `docs/report.png`, which is a screenshot of `docs/report.html`.

[docs/design.md](docs/design.md) explains why things are the way they are.
