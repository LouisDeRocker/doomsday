'use strict';
// Loaded into every Node.js process of the command under test (NODE_OPTIONS=--require).
// Shifts everything that reads the wall clock. Timers and performance.now() are left alone.
(() => {
  const env = process.env;
  const LOADED = Symbol.for('doomsday.clock');
  if (env.DOOMSDAY_OFFSET === undefined || globalThis[LOADED]) return;
  Object.defineProperty(globalThis, LOADED, { value: true });

  const vm = require('node:vm');
  const path = require('node:path');
  const { fileURLToPath } = require('node:url');
  // Keep our own reference: tests may mock fs.
  const { appendFileSync } = require('node:fs');

  const realNow = Date.now;
  const offset = Number(env.DOOMSDAY_OFFSET);
  const pinOffset = Number(env.DOOMSDAY_PIN_OFFSET || 0);
  const root = env.DOOMSDAY_ROOT || process.cwd();
  const pins = new Set(JSON.parse(env.DOOMSDAY_PINS || '[]'));
  const tracing = env.DOOMSDAY_TRACE === '1';
  const watching = tracing || pins.size > 0;
  const seen = new Set();
  let busy = false;

  const log = (line) => {
    try {
      appendFileSync(path.join(env.DOOMSDAY_DIR, 'clock.log'), line + '\n');
    } catch {
      // No write access from here (e.g. a locked down process): nothing to report.
    }
  };
  log('load node');

  /** File and line of the project code that is asking for the time. */
  function callSite() {
    const limit = Error.stackTraceLimit;
    Error.stackTraceLimit = 60;
    const stack = String(new Error().stack);
    Error.stackTraceLimit = limit;

    let dependency = null;
    for (const line of stack.split('\n')) {
      const match = /(?:\(|at (?:async )?)([^()]+?):(\d+):\d+\)?$/.exec(line.trim());
      if (!match) continue;
      let file = match[1].replace(/\?.*$/, '');
      if (file.startsWith('node:') || file === __filename) continue;
      if (file.startsWith('file://')) {
        try {
          file = fileURLToPath(file);
        } catch {
          continue;
        }
      }
      if (!path.isAbsolute(file) || /[\\/]node_modules[\\/]npm[\\/]/.test(file)) continue;
      const relative = path.relative(root, file).split(path.sep).join('/');
      const site = `${relative}:${match[2]}`;
      const outside = relative.startsWith('..') || path.isAbsolute(relative); // absolute: another drive
      if (!outside && !relative.includes('node_modules/')) return site;
      dependency ??= site;
    }
    return dependency;
  }

  function now() {
    const real = realNow();
    if (!watching || busy) return real + offset;
    busy = true;
    try {
      const site = callSite();
      if (tracing && site && !seen.has(site)) {
        seen.add(site);
        log(`read ${site}`);
      }
      return real + (pins.has(site) ? pinOffset : offset);
    } finally {
      busy = false;
    }
  }

  function patchRealm(realm) {
    const RealDate = realm.Date;
    const FakeDate = new Proxy(RealDate, {
      construct: (target, args, newTarget) =>
        Reflect.construct(target, args.length ? args : [now()], newTarget === FakeDate ? target : newTarget),
      apply: (target) => new target(now()).toString(),
    });
    const define = (object, key, value) =>
      Object.defineProperty(object, key, { value, writable: true, configurable: true, enumerable: false });
    define(RealDate, 'now', { now: () => now() }.now);
    define(RealDate.prototype, 'constructor', FakeDate);
    define(realm, 'Date', FakeDate);

    const format = realm.Intl?.DateTimeFormat.prototype;
    if (format) {
      const { get } = Object.getOwnPropertyDescriptor(format, 'format');
      const wrapped = new WeakMap();
      Object.defineProperty(format, 'format', {
        configurable: true,
        get() {
          if (!wrapped.has(this)) {
            const original = get.call(this);
            wrapped.set(this, (date) => original(date === undefined ? now() : date));
          }
          return wrapped.get(this);
        },
      });
      const { formatToParts } = format;
      define(format, 'formatToParts', function (date) {
        return formatToParts.call(this, date === undefined ? now() : date);
      });
    }

    const Temporal = realm.Temporal;
    if (Temporal?.Now) {
      const instant = () => Temporal.Instant.fromEpochMilliseconds(now());
      const zoned = (zone) => instant().toZonedDateTimeISO(zone ?? Temporal.Now.timeZoneId());
      define(Temporal.Now, 'instant', instant);
      define(Temporal.Now, 'zonedDateTimeISO', zoned);
      define(Temporal.Now, 'plainDateTimeISO', (zone) => zoned(zone).toPlainDateTime());
      define(Temporal.Now, 'plainDateISO', (zone) => zoned(zone).toPlainDate());
      define(Temporal.Now, 'plainTimeISO', (zone) => zoned(zone).toPlainTime());
    }
  }

  patchRealm(globalThis);

  // Jest and jsdom run tests in a new context, which brings its own unpatched Date.
  const { createContext, runInContext } = vm;
  vm.createContext = function (...args) {
    const context = createContext.apply(this, args);
    try {
      patchRealm(runInContext('globalThis', context));
    } catch {
      // A context without Date has no clock to shift.
    }
    return context;
  };
  require('node:module').syncBuiltinESMExports();
})();
