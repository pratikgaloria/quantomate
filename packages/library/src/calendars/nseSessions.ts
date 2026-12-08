/** Full-length weekend sessions explicitly confirmed by NSE; this is not a holiday calendar. */
const fullLengthWeekendSessions = new Set([
  // Union Budget: https://nsearchives.nseindia.com/content/circulars/CMTR72349.pdf
  '2026-02-01',
]);

export function isNSEFullLengthSessionDate(date: string): boolean {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return (weekday >= 1 && weekday <= 5) || fullLengthWeekendSessions.has(date);
}
