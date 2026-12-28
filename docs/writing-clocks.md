# Writing a clock

A clock tells Doomsday how to shift time inside a language or runtime. It is one
file that returns environment variables:

```js
export default {
  name: 'ruby',
  env({ env, epoch, tz }) {
    return { RUBYOPT: `${env.RUBYOPT ?? ''} -r /path/to/hook.rb` };
  },
};
```

`env` holds the variables so far, so add to existing values instead of replacing
them. Use the clock with `--clock ./ruby.js`, or publish it as
`doomsday-clock-ruby` and use `--clock ruby`.

## What the hook has to do

Your hook runs inside the program, before anything else. It gets:

| Variable | Meaning |
| --- | --- |
| `DOOMSDAY_OFFSET` | Milliseconds to add to the real time |
| `DOOMSDAY_DIR` | A folder for `clock.log` |
| `DOOMSDAY_ROOT` | The project folder |
| `DOOMSDAY_TRACE` | `1` when Doomsday wants to know who reads the clock |
| `DOOMSDAY_PINS` | JSON list of `"file:line"` that get another time |
| `DOOMSDAY_PIN_OFFSET` | Milliseconds to add for those lines |

1. **Shift** everything that reads the wall clock. Leave timers and monotonic clocks alone.
2. **Report** by appending the line `load ruby` to `clock.log`. Without it, Doomsday
   says that the clock never reached the program, instead of a false "all clear".
3. **Trace**, when asked: append `read src/billing.rb:12` the first time a line of the
   project reads the clock. Paths are relative to the project, with forward slashes. When a
   library reads the clock, name the line of the project that called it.
4. **Pin**: a line in `DOOMSDAY_PINS` gets `DOOMSDAY_PIN_OFFSET` instead.

Steps 3 and 4 let Doomsday name the guilty line. Without them it still finds the dates.
A clock that cannot do step 2 either sets `silent: true`.

The [Python hook](../src/clocks/python/sitecustomize.py) is a good one to copy from. For a
clock without a hook, see [libfaketime](../examples/clocks/libfaketime.js).
