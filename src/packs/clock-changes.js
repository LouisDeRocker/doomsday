const HOUR = 3_600_000;
const iso = (epoch) => new Date(epoch).toISOString();

export default {
  name: 'clock-changes',
  description: 'The nights daylight saving time starts and ends',
  moments({ tz, now, clockChanges }) {
    // Servers and CI often run in UTC, where the clocks never change. Your users do not live there.
    const own = clockChanges(tz, now.getTime(), 2);
    const zone = own.length ? tz : 'America/New_York';
    const changes = own.length ? own : clockChanges(zone, now.getTime(), 2);
    return changes.flatMap(({ epoch, forward }) => {
      const name = forward ? 'clocks go forward' : 'clocks go back';
      return [
        { at: iso(epoch - 14 * HOUR), tz: zone, label: `Day before the ${name}` },
        { at: iso(epoch - HOUR / 2), tz: zone, label: `Half an hour before the ${name}` },
        { at: iso(epoch + HOUR / 2), tz: zone, label: `Half an hour after the ${name}` },
      ];
    });
  },
};
