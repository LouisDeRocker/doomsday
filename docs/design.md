# Design

## Why

Some bugs sleep until a date: a coupon that expires, 29 February, the night the
clocks change. You normally meet them on the day itself. Doomsday runs your own
command on those days in advance and tells you which day breaks, from what
moment, and which line of code asked for the time.

**Goals**

- One command, no configuration, no change to the project being checked.
- Name the moment (to the minute) and the cause (a line of code), not just "it failed".
- Anyone can add dates (a *pack*) or a runtime (a *clock*) with one small file.
- No runtime dependencies. This tool loads itself into your processes, so you
  should be able to read all of it.

**Non-goals**

- Replacing `freezegun`, `sinon` or Jest fake timers. Those pin a date inside
  one test you already thought of. Doomsday looks for the dates you did not.
- Proving software correct. It only sees code that your command executes.

**It would be a failure if** it raised false alarms that people learn to ignore,
or said "all clear" when the fake clock never reached the program.

## How it works

1. **Baseline.** Run the command at the present time, with the clock installed
   but not shifted. If that fails there is nothing to compare with, so stop.
   If no process loaded a clock, stop as well.
2. **Scan.** Packs supply *moments*. Run the command once at each. A failure is
   repeated once; if the repeat passes, the moment is reported as flaky.
3. **Narrow down.** Bisect between the last moment that passed and the first
   that failed, to the minute.
4. **Blame.** Record every place that reads the clock during the failing run,
   then give *only some of those places* the real time and run again. The
   smallest set that turns the run green is the cause. This is an experiment,
   not a guess from a stack trace.
5. **Look underneath.** An expired coupon in March hides a leap year bug in the
   February after it. Keep the confirmed cause pinned to the real time and
   repeat steps 3 and 4 for dates that still fail.

## Approaches considered

| Approach | Why not (or why) |
| --- | --- |
| Change the system clock | Needs root, breaks everything else on the machine |
| `libfaketime` | Works for many languages, but must be installed and cannot tell *who* read the clock. Available as an example clock |
| Static analysis for `new Date()` | Finds thousands of harmless lines and cannot say when they break |
| **Hooks inside the runtime** | Chosen. Nothing to install, and each clock read can be traced and controlled |

## Parts

| Part | Job |
| --- | --- |
| `src/clocks/` | Shift time inside a runtime. Node (`--require`) and Python (`sitecustomize`) |
| `src/packs/` | Supply moments worth testing |
| `src/runner.js` | Run the command once at one moment |
| `src/scan.js` | The five steps above |
| `src/blame.js` | Find the smallest set of clock reads that explains a failure |
| `src/reporters/` | Terminal, HTML, badge and Markdown. JSON is the result object itself |

## Known limits

- Code that gets the time elsewhere (a database's `NOW()`, a Go or Rust binary)
  keeps seeing the real time.
- Tests that talk to real servers can fail because the server knows the real date.
- The start of a problem is accurate to about the duration of one run.
