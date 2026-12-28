export default {
  name: 'time-zones',
  description: 'The same software, used on the other side of the world',
  moments({ today, addDays }) {
    const tomorrow = addDays(today, 1);
    return [
      { at: `${tomorrow}T00:15`, label: 'Just after midnight' },
      { at: `${tomorrow}T23:45`, label: 'Just before midnight' },
      { at: `${tomorrow}T08:00`, tz: 'Asia/Tokyo', label: 'Morning in Tokyo, still yesterday in UTC' },
      { at: `${tomorrow}T18:00`, tz: 'America/Los_Angeles', label: 'Evening in Los Angeles, already tomorrow in UTC' },
      { at: `${tomorrow}T12:00`, tz: 'Asia/Kolkata', label: 'Noon in Kolkata, half an hour off (UTC+5:30)' },
      { at: `${tomorrow}T12:00`, tz: 'Pacific/Kiritimati', label: 'Noon on Kiritimati, the first to see a new day (UTC+14)' },
    ];
  },
};
