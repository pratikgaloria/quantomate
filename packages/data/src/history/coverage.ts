import { Bar } from '@quantomate/core';
import { isNSEFullLengthSessionDate } from '@quantomate/library';
import { HistoricalCalendarPolicy, HistoricalDataError, HistoricalInterval } from './types';
import { HISTORY_MINUTE_MS, indianSessionDate } from './dates';

/** Ignore observations outside the declared normal session, without shifting timestamps. */
export function normalizeIndianHistoryDay(bars: readonly Bar[], interval: HistoricalInterval, date: string): readonly Bar[] {
  if (interval === '1d') return bars;
  const openTime = Date.parse(`${date}T09:15:00+05:30`);
  return bars.filter(bar => bar.timestamp >= openTime && bar.timestamp < openTime + 375 * HISTORY_MINUTE_MS);
}

/** Indian normal-session coverage; other exchanges can supply a different validator. */
export function validateIndianHistoryDay(bars: readonly Bar[], interval: HistoricalInterval, date: string): void {
  if (bars.length && !isNSEFullLengthSessionDate(date)) {
    throw new HistoricalDataError('coverage', `Non-normal weekend session ${date} needs an explicit special-session policy`);
  }
  if (interval === '1d' && bars.length > 1) throw new HistoricalDataError('coverage', `Duplicate daily candles for ${date}`);
  const openTime = Date.parse(`${date}T09:15:00+05:30`);
  if (interval === '1m' && bars.length !== 375) throw new HistoricalDataError('coverage', `Incomplete minute history for ${date}: expected 375 normal-session candles, received ${bars.length}`);
  bars.forEach((bar, index) => {
    if (!Number.isSafeInteger(bar.timestamp) || indianSessionDate(bar.timestamp) !== date
      || ![bar.open, bar.high, bar.low, bar.close, bar.volume].every(Number.isFinite)
      || bar.low <= 0 || bar.low > Math.min(bar.open, bar.close) || bar.high < Math.max(bar.open, bar.close)
      || bar.low > bar.high || bar.volume < 0
      || (interval === '1m' && bar.timestamp !== openTime + index * HISTORY_MINUTE_MS)) {
      throw new HistoricalDataError('coverage', `Invalid or misaligned ${interval} candle for ${date} at index ${index}`);
    }
  });
}

export const INDIAN_NORMAL_HISTORY_CALENDAR: HistoricalCalendarPolicy = {
  dateOf: indianSessionDate,
  completedAt: date => Date.parse(`${date}T15:30:00+05:30`),
  isNonTradingWeekend: date => !isNSEFullLengthSessionDate(date),
  normalizeDay: normalizeIndianHistoryDay,
  validateDay: validateIndianHistoryDay,
};
