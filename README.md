<h1>Doomsday</h1>

**Find out on which day your software breaks, before that day comes.**

[![npm](https://img.shields.io/npm/v/doomsday-cli)](https://www.npmjs.com/package/doomsday-cli)
[![CI](https://github.com/LouisDeRocker/doomsday/actions/workflows/ci.yml/badge.svg)](https://github.com/LouisDeRocker/doomsday/actions/workflows/ci.yml)
![The badge of the example shop: doomsday on 14 March 2027](docs/badge.svg)

A coupon expires. Somebody signs up on 29 February. The clocks change tonight.
Your tests are green today and red that morning, and you find out together with
your users.

Doomsday runs the tests you already have on the dates that tend to break
software. It tells you which day breaks yours, from what minute, and which line
of code is to blame.

![Doomsday finds three dates that break an example shop, each with the line that causes it](docs/demo.svg)

## Try it

In a project with tests in Node.js or Python:

```sh
npx doomsday-cli
```

That is all. It picks up `npm test` or `pytest` by itself, never changes your
files, and leaves the clock of your computer alone. You need Node.js 22 or newer.

```sh
npx doomsday-cli npm run test:unit    # run something else
npx doomsday-cli --html report.html   # a calendar to share
npx doomsday-cli --jobs 4             # faster, if your tests can run side by side
npx doomsday-cli --help
```

Using it more often? Run `npm install --save-dev doomsday-cli`, and from then on
`npx doomsday` is enough.

No tests? Any command that exits with an error when something is wrong will do,
such as a build or a script.

## What it finds

| Dates | Typical bug |
| --- | --- |
| Tomorrow up to five years from now | Certificates, licences, tokens and test data that expire |
| 29 February and its neighbours | `year + 1` lands on a day that does not exist |
| The nights the clocks change | "24 hours later" is not "tomorrow, same time" |
| 31 January, 31 March | "A month later" skips a month |
| New Year | Week numbers, and reports that mix up two years |
| Morning in Tokyo, evening in Los Angeles | "Today" is yesterday or tomorrow in UTC |
| 19 January 2038 | 32-bit clocks run out |

## How it knows the cause

It does not guess from a stack trace. It runs an experiment.

When a date fails, Doomsday gives **one line at a time** the real date, while the
rest of your program stays in the future. If that turns the tests green, that
line is the cause. It then keeps that problem out of the way and looks for the
next one, so a coupon that expires in March cannot hide a leap year bug in the
February after it.

[How it works in detail](docs/design.md)

## Share the result

`--html report.html` writes one file that you can send to anybody:

![A tear-off calendar showing 14 March 2027 in red, next to the words: this breaks in 76 days](docs/report.png)

`--badge doomsday.svg` makes the badge at the top of this page. `--json` and
`--markdown` are there for your own tools.

## Check every week, on GitHub

This opens an issue when something will break within 90 days, keeps it up to
date, and closes it when the problem is gone.

```yaml
# .github/workflows/doomsday.yml
name: Doomsday
on:
  schedule:
    - cron: '17 5 * * 1' # Monday morning
  workflow_dispatch:
permissions:
  contents: read
  issues: write
jobs:
  doomsday:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - run: npm ci
      - uses: LouisDeRocker/doomsday@main
        with:
          command: npm test
          options: --time-limit 20m
```

All inputs are described in [action.yml](action.yml).

## Make it yours

**Add your own dates.** A pack is one small file. This creates one that works:

```sh
npx doomsday-cli new-pack school-years
npx doomsday-cli --pack ./school-years.mjs
```

```js
export default {
  name: 'school-years',
  moments: ({ year }) => [
    { at: `${year + 1}-09-01T08:00`, label: 'First school day' },
  ],
};
```

Publish it to npm as `doomsday-pack-school-years` and everybody can use it with
`--pack school-years`. Two extra packs are built in: `holidays-be` and `ramadan`.
[Writing a pack](docs/writing-packs.md)

**Add a language.** A clock tells Doomsday how to shift time somewhere else.
[This example](examples/clocks/libfaketime.js) covers Ruby, PHP and C.
[Writing a clock](docs/writing-clocks.md)

**Build on top of it.** Everything the command line does is also a function:

```js
import { scan } from 'doomsday-cli';

const { doomsdays } = await scan({ command: ['npm', 'test'] });
```

Ideas that would be very welcome: holidays of your country, clocks for Ruby, Java
or PHP that can name the guilty line, tax years, sports seasons. See
[CONTRIBUTING.md](CONTRIBUTING.md).

## Good to know

- It finds bugs in code that your tests run. Code without tests stays silent.
- Your tests run about 30 times, and more when something breaks. Use
  `--time-limit 10m` for a slow suite: you get what is known by then.
- Tests that talk to real servers may fail because the server knows the real date.
- A database's own `NOW()` and programs written in Go or Rust keep the real time.
- Tests that pin their own date, with Jest, Vitest, sinon, freezegun or
  time-machine, keep working and keep their date.
- It is tested on Linux, macOS and Windows. On Windows, Python cannot see the clocks
  change during a run, so check those nights on another system.

## Licence

[MIT](LICENSE). The report uses the [Rokkitt](https://github.com/googlefonts/RokkittFont)
typeface under the [Open Font License](src/reporters/rokkitt-OFL.txt).
