const calendar = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { month: 'numeric', day: 'numeric', timeZone: 'UTC' });
const RAMADAN = '9';

export default {
  name: 'ramadan',
  description: 'First and last day of the next Ramadan, and Eid al-Fitr',
  optional: true,
  moments({ today, addDays }) {
    const month = (date) => calendar.formatToParts(new Date(`${date}T12:00Z`)).find((p) => p.type === 'month').value;
    let day = addDays(today, 1);
    while (!(month(day) === RAMADAN && month(addDays(day, -1)) !== RAMADAN)) day = addDays(day, 1);
    const first = day;
    while (month(day) === RAMADAN) day = addDays(day, 1);
    // The Umm al-Qura calendar is calculated. Local sightings can differ by a day.
    return [
      { at: `${first}T12:00`, label: 'First day of Ramadan' },
      { at: `${addDays(day, -1)}T12:00`, label: 'Last day of Ramadan' },
      { at: `${day}T12:00`, label: 'Eid al-Fitr' },
    ];
  },
};
