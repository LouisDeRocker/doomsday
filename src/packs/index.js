import clockChanges from './clock-changes.js';
import expiry from './expiry.js';
import holidaysBe from './holidays-be.js';
import leapDays from './leap-days.js';
import monthEnds from './month-ends.js';
import ramadan from './ramadan.js';
import timeZones from './time-zones.js';
import y2038 from './y2038.js';
import yearEdges from './year-edges.js';

// Adding a pack to Doomsday itself? Import it above and list it here.
// Packs with `optional: true` only run when somebody asks for them with --pack.
export default [expiry, timeZones, monthEnds, yearEdges, clockChanges, leapDays, y2038, holidaysBe, ramadan];
