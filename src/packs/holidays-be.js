/** Easter Sunday (Gregorian calendar), by the Meeus/Jones/Butcher method. */
function easter(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return `${year}-${String(Math.floor(n / 31)).padStart(2, '0')}-${String((n % 31) + 1).padStart(2, '0')}`;
}

export default {
  name: 'holidays-be',
  description: 'Public holidays in Belgium for the coming year',
  optional: true,
  moments({ today, year, addDays }) {
    const holidays = (y) => [
      [`${y}-01-01`, "New Year's Day"],
      [addDays(easter(y), 1), 'Easter Monday'],
      [`${y}-05-01`, 'Labour Day'],
      [addDays(easter(y), 39), 'Ascension Day'],
      [addDays(easter(y), 50), 'Whit Monday'],
      [`${y}-07-21`, 'Belgian National Day'],
      [`${y}-08-15`, 'Assumption of Mary'],
      [`${y}-11-01`, "All Saints' Day"],
      [`${y}-11-11`, 'Armistice Day'],
      [`${y}-12-25`, 'Christmas Day'],
    ];
    return [...holidays(year), ...holidays(year + 1)]
      .filter(([date]) => date > today && date <= addDays(today, 366))
      .map(([date, label]) => ({ at: `${date}T12:00`, tz: 'Europe/Brussels', label }));
  },
};
