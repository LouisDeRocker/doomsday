# Writing a pack

A pack is a list of moments that are worth testing. Start with one that works:

```sh
doomsday new-pack tax-years
doomsday --only ./tax-years.mjs --list    # look at the dates
doomsday --pack ./tax-years.mjs           # use them, next to the normal ones
```

## The file

```js
export default {
  name: 'tax-years',
  description: 'The first and last day of the UK tax year',
  moments({ year }) {
    return [
      { at: `${year + 1}-04-05T23:30`, label: 'Last minutes of the tax year', tz: 'Europe/London' },
      { at: `${year + 1}-04-06T00:30`, label: 'First minutes of the tax year', tz: 'Europe/London' },
    ];
  },
};
```

Each moment has:

| Field | Meaning |
| --- | --- |
| `at` | `2027-04-05`, `2027-04-05T23:30` on the wall clock of `tz`, or `2027-04-05T22:30Z` |
| `label` | Why this moment matters, in a few words. People see it in the report |
| `tz` | Optional time zone. Without it, the one Doomsday runs in |

`moments` receives:

| Name | Example | |
| --- | --- | --- |
| `year` | `2026` | |
| `today` | `'2026-12-28'` | Easy to compare with other dates |
| `time` | `'10:00'` | |
| `now` | a `Date` | |
| `tz` | `'Europe/Brussels'` | |
| `addDays(date, days)` | `addDays('2026-12-28', 7)` gives `'2027-01-04'` | |
| `clockChanges(tz, from, count)` | `[{ epoch, forward }]` | When the clocks change next |

Dates in the past and duplicates are dropped for you, so returning this year and
next year is fine.

## What makes a good pack

- **Few moments.** Every moment costs a full test run. Ten good ones beat a hundred.
- **Edges.** The minutes before and after midnight find more than noon does.
- **Always something.** A pack should give a useful date on any day of the year.

## Sharing it

Name the npm package `doomsday-pack-<name>`. Once it is installed,
`--pack <name>` finds it. For dates that many people need, open a pull request
that adds the pack to `src/packs/` instead.
