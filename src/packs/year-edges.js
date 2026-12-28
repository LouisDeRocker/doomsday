export default {
  name: 'year-edges',
  description: 'The last and first day of the year',
  moments: ({ year, today }) => [
    { at: `${year}-12-31T12:00`, label: "New Year's Eve" },
    { at: `${year + 1}-01-01T00:00`, label: 'New year, midnight' },
    ...(today.slice(5) > '11-30'
      ? [
          { at: `${year + 1}-12-31T12:00`, label: "Next New Year's Eve" },
          { at: `${year + 2}-01-01T00:00`, label: 'The new year after that, midnight' },
        ]
      : []),
  ],
};
