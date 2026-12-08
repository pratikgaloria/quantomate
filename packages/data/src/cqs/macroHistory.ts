import { createCQSSessionSchedule } from '@quantomate/library';
import { CQSDailyHistory, CQSDailyCalendar, CQSMacroPolicy } from './types';
import { consolidatePublishedWeeks } from '../aggregation';

const DAY_MS = 86_400_000;

function weekStart(date: string): number {
  const day = Date.parse(`${date}T00:00:00Z`);
  return day - ((new Date(day).getUTCDay() + 6) % 7) * DAY_MS;
}

// Exchange-local Monday midnight represented as a UTC instant.
const exchangeWeekStart = (date: string) => weekStart(date) - 330 * 60_000;

/** Weekly data is available only after its calendar week has ended, never midweek. */
export function prepareMacroHistory(history: readonly CQSDailyHistory[], policy: CQSMacroPolicy = { basis: 'baseline-mixed' },
  calendar?: CQSDailyCalendar) {
  if (policy.basis === 'provider-daily') return preparePublishedMacroHistory(history, policy.seedDate, calendar);
  const daily = history.map(({ sessionDate, bar }) => {
    const schedule = createCQSSessionSchedule(sessionDate);
    return { bar: { ...bar, timestamp: schedule.openTime }, availableAt: schedule.closeTime, sessionDate };
  });
  for (let index = 1; index < daily.length; index++) {
    if (daily[index].bar.timestamp <= daily[index - 1].bar.timestamp) throw new Error('Daily CQS history must be unique and chronological');
  }
  return { daily, weekly: consolidatePublishedWeeks(daily, exchangeWeekStart) };
}

function preparePublishedMacroHistory(history: readonly CQSDailyHistory[], seedDate: string, calendar?: CQSDailyCalendar) {
  const validDate = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date)
    && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
  if (!validDate(seedDate) || !calendar || !validDate(calendar.startDate) || !validDate(calendar.endDate)
    || calendar.startDate > seedDate || calendar.endDate < seedDate) {
    throw new Error('Provider-daily CQS requires a valid fixed seedDate and a complete daily calendar covering that seed');
  }
  const dates = calendar.tradingDates.filter(date => date >= seedDate);
  if (calendar.tradingDates.some((date, index) => !validDate(date) || date < calendar.startDate || date > calendar.endDate
    || (index > 0 && date <= calendar.tradingDates[index - 1]))) throw new Error('Invalid provider daily calendar chronology');
  const selected = history.filter(candle => candle.sessionDate >= seedDate);
  if (selected.length !== dates.length || selected.some((candle, index) => candle.sessionDate !== dates[index])) {
    throw new Error('Provider daily candles must exactly match the complete calendar from the fixed seed');
  }
  const daily = selected.map(({ sessionDate, bar }, index) => {
    const schedule = createCQSSessionSchedule(sessionDate);
    if (![bar.open, bar.high, bar.low, bar.close, bar.volume].every(Number.isFinite) || bar.low <= 0
      || bar.low > Math.min(bar.open, bar.close) || bar.high < Math.max(bar.open, bar.close) || bar.volume < 0) {
      throw new Error(`Invalid provider daily candle ${sessionDate}`);
    }
    return { bar: { ...bar, timestamp: schedule.openTime }, sessionDate,
      // Final daily values are an end-of-day data product. No same-session use.
      availableAt: index + 1 < dates.length ? createCQSSessionSchedule(dates[index + 1]).openTime : Infinity };
  });
  return { daily, weekly: consolidatePublishedWeeks(daily, exchangeWeekStart) };
}
