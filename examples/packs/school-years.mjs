/** Flemish schools: the year starts on 1 September and ends on 30 June. */
export default {
  name: 'school-years',
  description: 'First and last school day in Flanders',
  moments({ year }) {
    return [year, year + 1].flatMap((y) => [
      { at: `${y}-06-30T15:00`, tz: 'Europe/Brussels', label: 'Last school day' },
      { at: `${y}-09-01T08:30`, tz: 'Europe/Brussels', label: 'First school day' },
    ]);
  },
};
