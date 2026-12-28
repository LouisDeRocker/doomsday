export default {
  name: 'month-ends',
  description: 'Days that the next or previous month does not have',
  moments({ today, year, addDays }) {
    const next = (monthDay) => (`${year}-${monthDay}` >= today ? year : year + 1) + `-${monthDay}`;
    const firstOfNextMonth = addDays(`${today.slice(0, 7)}-01`, 32).slice(0, 7) + '-01';
    return [
      { at: `${addDays(firstOfNextMonth, -1)}T12:00`, label: 'Last day of this month' },
      { at: `${firstOfNextMonth}T00:00`, label: 'First of next month, midnight' },
      { at: `${next('01-31')}T12:00`, label: '31 January: a month later does not exist' },
      { at: `${next('03-31')}T12:00`, label: '31 March: a month earlier does not exist' },
    ];
  },
};
