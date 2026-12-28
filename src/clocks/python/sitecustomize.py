"""Loaded by every Python process of the command under test (through PYTHONPATH).

Shifts everything that reads the wall clock. Monotonic clocks are left alone.
"""
import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))


def _install():
    import ctypes
    import datetime
    import functools
    import gc
    import json
    import sysconfig
    import time

    env = os.environ
    if sys.platform == "win32":
        # Windows does not know names like Europe/Brussels. Give it the offset of this moment instead.
        minutes = int(env.get("DOOMSDAY_UTC_OFFSET") or 0)
        env["TZ"] = "DMY%s%02d:%02d" % ("-" if minutes > 0 else "+", abs(minutes) // 60, abs(minutes) % 60)

    offset = int(env["DOOMSDAY_OFFSET"])
    pin_offset = int(env.get("DOOMSDAY_PIN_OFFSET") or 0)
    root = os.path.realpath(env.get("DOOMSDAY_ROOT") or os.getcwd())
    pins = set(json.loads(env.get("DOOMSDAY_PINS") or "[]"))
    tracing = env.get("DOOMSDAY_TRACE") == "1"
    watching = tracing or bool(pins)
    log_path = os.path.join(env.get("DOOMSDAY_DIR", ""), "clock.log")
    stdlib = os.path.realpath(sysconfig.get_paths()["stdlib"])
    seen = set()
    open_file, write, close = os.open, os.write, os.close
    flags = os.O_WRONLY | os.O_APPEND | os.O_CREAT | getattr(os, "O_BINARY", 0)

    def log(line):
        try:
            handle = open_file(log_path, flags, 0o644)
            try:
                write(handle, (line + "\n").encode())
            finally:
                close(handle)
        except OSError:
            pass

    @functools.lru_cache(maxsize=None)
    def locate(filename):
        """(path relative to the project, is it project code) or None for the interpreter itself."""
        if filename.startswith("<"):
            return None
        full = os.path.realpath(filename)
        installed = "site-packages" in full or "dist-packages" in full
        if full.startswith(_HERE) or (full.startswith(stdlib) and not installed):
            return None
        try:
            relative = os.path.relpath(full, root).replace(os.sep, "/")
        except ValueError:  # Another drive on Windows.
            return full.replace(os.sep, "/"), False
        return relative, not (installed or relative.startswith(".."))

    def call_site():
        """File and line of the project code that is asking for the time."""
        frame = sys._getframe(2)
        dependency = None
        while frame is not None:
            place = locate(frame.f_code.co_filename)
            if place:
                site = "%s:%d" % (place[0], frame.f_lineno)
                if place[1]:
                    return site
                dependency = dependency or site
            frame = frame.f_back
        return dependency

    def current_offset():
        """Milliseconds to add for whoever is asking."""
        if not watching:
            return offset
        site = call_site()
        if tracing and site and site not in seen:
            seen.add(site)
            log("read " + site)
        return pin_offset if site in pins else offset

    real = {
        name: getattr(time, name)
        for name in ("time", "time_ns", "localtime", "gmtime", "strftime", "ctime", "asctime")
    }

    def fake_time():
        return real["time"]() + current_offset() / 1000

    def fake_time_ns():
        return real["time_ns"]() + current_offset() * 1_000_000

    def fake_localtime(seconds=None):
        return real["localtime"](fake_time() if seconds is None else seconds)

    def fake_gmtime(seconds=None):
        return real["gmtime"](fake_time() if seconds is None else seconds)

    def fake_strftime(format, t=None):
        return real["strftime"](format, fake_localtime() if t is None else t)

    def fake_ctime(seconds=None):
        return real["ctime"](fake_time() if seconds is None else seconds)

    def fake_asctime(t=None):
        return real["asctime"](fake_localtime() if t is None else t)

    fakes = {
        "time": fake_time,
        "time_ns": fake_time_ns,
        "localtime": fake_localtime,
        "gmtime": fake_gmtime,
        "strftime": fake_strftime,
        "ctime": fake_ctime,
        "asctime": fake_asctime,
    }
    for name, fake in fakes.items():
        fake.__name__ = fake.__qualname__ = name

    def now(cls, tz=None):
        """Current time, shifted by Doomsday."""
        return cls.fromtimestamp(fake_time(), tz)

    def utcnow(cls):
        """Current UTC time, shifted by Doomsday."""
        return cls.fromtimestamp(fake_time(), datetime.timezone.utc).replace(tzinfo=None)

    def today(cls):
        """Current day or time, shifted by Doomsday."""
        return cls.fromtimestamp(fake_time())

    # Replace the methods on the real C classes. Subclassing them instead (and swapping
    # datetime.datetime) would break isinstance(), pickling and freezegun's own metaclass.
    def class_dict(cls):
        return gc.get_referents(cls.__dict__)[0]

    methods = [
        (datetime.datetime, "now", now),
        (datetime.datetime, "utcnow", utcnow),
        (datetime.datetime, "today", today),
        (datetime.date, "today", today),
    ]
    originals = [class_dict(cls).get(name) for cls, name, _ in methods]

    def set_method(cls, name, value):
        if value is None:
            class_dict(cls).pop(name, None)
        else:
            class_dict(cls)[name] = value
        ctypes.pythonapi.PyType_Modified(ctypes.py_object(cls))

    def install():
        for name, fake in fakes.items():
            setattr(time, name, fake)
        for cls, name, fake in methods:
            set_method(cls, name, classmethod(fake))

    def uninstall():
        for name, function in real.items():
            setattr(time, name, function)
        for (cls, name, _), original in zip(methods, originals):
            set_method(cls, name, original)

    install()

    class TimeMachine:
        """time-machine rewrites the original C functions in place and crashes on ours.

        Step aside while it is travelling, and come back when it returns.
        """

        def find_spec(self, name, path=None, target=None):
            if name in ("time_machine", "_time_machine"):
                sys.meta_path.remove(self)
                uninstall()
                import _time_machine

                if hasattr(_time_machine, "unpatch"):
                    patch, unpatch = _time_machine.patch, _time_machine.unpatch
                    _time_machine.patch = lambda: (uninstall(), patch())
                    _time_machine.unpatch = lambda: (unpatch(), install())
                    install()
                else:  # Old versions never put the originals back.
                    log("conflict time-machine")
            return None

    sys.meta_path.insert(0, TimeMachine())
    log("load python")


def _chain():
    """Run the sitecustomize that ours is hiding, if there is one."""
    for entry in sys.path:
        candidate = os.path.join(entry or os.getcwd(), "sitecustomize.py")
        if os.path.isfile(candidate) and os.path.dirname(os.path.abspath(candidate)) != _HERE:
            with open(candidate, "rb") as source:
                exec(compile(source.read(), candidate, "exec"), {"__name__": "sitecustomize", "__file__": candidate})
            return


if "DOOMSDAY_OFFSET" in os.environ:
    _install()
_chain()
