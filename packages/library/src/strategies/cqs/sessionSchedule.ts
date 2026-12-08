import { isNSEFullLengthSessionDate } from '../../calendars/nseSessions';

const MINUTE_MS = 60_000;

export interface CQSSessionWindow {
  readonly sessionId: string;
  readonly startTime: number;
  readonly endTime: number;
}

export interface CQSSessionSchedule {
  readonly sessionId: string;
  readonly openTime: number;
  readonly closeTime: number;
  readonly entryStartTime: number;
  readonly entryCutoffTime: number;
  readonly squareOffTime: number;
  readonly twoMinute: readonly CQSSessionWindow[];
  readonly tenMinute: readonly CQSSessionWindow[];
  readonly hourly: readonly CQSSessionWindow[];
  readonly daily: CQSSessionWindow;
}

/**
 * Boundary policy for one explicitly supplied normal NSE session date.
 * This is NOT a holiday calendar: callers must supply known trading dates and
 * reject special sessions. Explicit +05:30 offsets make it host-timezone independent.
 */
export function createCQSSessionSchedule(sessionDate: string): CQSSessionSchedule {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sessionDate)) throw new Error('CQS session date must be YYYY-MM-DD');
  const openTime = Date.parse(`${sessionDate}T09:15:00+05:30`);
  if (!Number.isFinite(openTime)
    || new Date(openTime + 330 * MINUTE_MS).toISOString().slice(0, 10) !== sessionDate) {
    throw new Error('Invalid CQS session date');
  }
  if (!isNSEFullLengthSessionDate(sessionDate)) throw new Error('Normal CQS sessions cannot be on unconfirmed weekends');
  const closeTime = openTime + 375 * MINUTE_MS;
  const window = (startTime: number, endTime: number): CQSSessionWindow => ({ sessionId: sessionDate, startTime, endTime });
  const buildWindows = (firstDurationMinutes: number, durationMinutes: number): CQSSessionWindow[] => {
    const windows = [window(openTime, openTime + firstDurationMinutes * MINUTE_MS)];
    for (let start = windows[0].endTime; start < closeTime; start += durationMinutes * MINUTE_MS) {
      windows.push(window(start, Math.min(start + durationMinutes * MINUTE_MS, closeTime)));
    }
    return windows;
  };
  return {
    sessionId: sessionDate,
    openTime,
    closeTime,
    entryStartTime: openTime + 5 * MINUTE_MS,
    entryCutoffTime: openTime + 346 * MINUTE_MS,
    squareOffTime: openTime + 365 * MINUTE_MS,
    twoMinute: buildWindows(1, 2),
    tenMinute: buildWindows(5, 10),
    hourly: buildWindows(45, 60),
    daily: window(openTime, closeTime),
  };
}
