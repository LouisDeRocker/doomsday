const STEPS = [
  [1, 'Tomorrow'],
  [7, 'One week from now'],
  [30, '30 days from now'],
  [90, '90 days from now'],
  [180, '180 days from now'],
  [366, 'A year from now'],
  [731, 'Two years from now'],
  [1827, 'Five years from now'],
];

export default {
  name: 'expiry',
  description: 'The coming days, months and years, for anything that expires',
  moments: ({ today, time, addDays }) =>
    STEPS.map(([days, label]) => ({ at: `${addDays(today, days)}T${time}`, label })),
};
