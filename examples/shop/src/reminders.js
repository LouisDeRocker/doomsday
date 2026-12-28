const DAY = 24 * 60 * 60 * 1000;

/** The same time tomorrow. */
export function remindTomorrow() {
  const now = new Date();
  return { asked: now, at: new Date(now.getTime() + DAY) };
}
