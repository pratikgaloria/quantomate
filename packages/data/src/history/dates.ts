const DAY_MS = 86_400_000;
export const HISTORY_MINUTE_MS = 60_000;

export function validateHistoryDate(date: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date))
    || new Date(date).toISOString().slice(0, 10) !== date) throw new Error('Historical dates must be valid YYYY-MM-DD values');
}

export function shiftHistoryDate(date: string, offset: number): string {
  validateHistoryDate(date);
  return new Date(Date.parse(date) + offset * DAY_MS).toISOString().slice(0, 10);
}

export function historyDates(startDate: string, endDate: string): string[] {
  validateHistoryDate(startDate); validateHistoryDate(endDate);
  if (startDate > endDate) throw new Error('Historical start date must precede end date');
  const result: string[] = [];
  for (let time = Date.parse(startDate); time <= Date.parse(endDate); time += DAY_MS) result.push(new Date(time).toISOString().slice(0, 10));
  return result;
}

export function indianSessionDate(timestamp: number): string {
  return new Date(timestamp + 330 * HISTORY_MINUTE_MS).toISOString().slice(0, 10);
}
