const isLeap = (year) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

export default {
  name: 'leap-days',
  description: 'The days around the next 29 February, and day 366',
  moments({ year, today }) {
    let leap = year;
    while (!isLeap(leap) || `${leap}-02-29` < today) leap++;
    return [
      { at: `${leap}-02-28T12:00`, label: 'Day before leap day' },
      { at: `${leap}-02-29T12:00`, label: 'Leap day' },
      { at: `${leap}-03-01T12:00`, label: 'Day after leap day' },
      { at: `${leap}-12-31T12:00`, label: 'Day 366 of the year' },
    ];
  },
};
