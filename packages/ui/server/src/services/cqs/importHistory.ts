import { prepareCQSData, FileHistoryArchive, historyDates, indianSessionDate, normalizeIndianHistoryDay, validateIndianHistoryDay } from '@quantomate/data';
import type { CQSDataSet } from './marketData';

/** Explicit import: the supplied provenance/calendar asserts the daily date span is complete. */
export async function importCQSHistory(data: CQSDataSet, archive: FileHistoryArchive, source: 'kite' | 'yahoo' | 'import') {
  if (!data.provenance?.source || !data.provenance.calendar || !Number.isFinite(Date.parse(data.provenance.retrievedAt))) {
    throw new Error('Imported history must include source, verified calendar and retrieval-time provenance');
  }
  if (!['^NSEI', 'NIFTY 50', 'NIFTY50', 'NSEI'].includes(data.provenance.symbol.toUpperCase())) throw new Error('CQS history imports require NIFTY 50 data');
  if (source !== 'import' && !data.provenance.source.toLowerCase().includes(source)) {
    throw new Error(`Input provenance does not identify ${source}; use the separate import partition instead`);
  }
  if (/synthetic|fixture|mock/i.test(data.provenance.source)) throw new Error('Synthetic fixtures cannot be imported into a real market-history archive');
  prepareCQSData(data); // Validate all normal-session minute coverage and macro warmup before publishing anything.
  const byDate = new Map(data.dailyHistory.map(day => [day.sessionDate, day.bar]));
  const dailyDates = [...byDate.keys()].sort();
  const dailyCalendarStart = data.dailyCalendar?.startDate ?? dailyDates[0];
  const dailyCalendarEnd = data.dailyCalendar?.endDate ?? dailyDates[dailyDates.length - 1];
  const minuteDates = [...new Set(data.minuteBars.map(bar => indianSessionDate(bar.timestamp)))].sort();
  let writtenDays = 0;
  let excludedOutOfSessionBars = 0;
  for (const date of historyDates(dailyCalendarStart, dailyCalendarEnd)) {
    const bar = byDate.get(date);
    const bars = bar ? [bar] : [];
    validateIndianHistoryDay(bars, '1d', date);
    await archive.write({ version: 1, source, symbol: '^NSEI', interval: '1d', date, fetchedAt: data.provenance.retrievedAt, bars });
    writtenDays++;
  }
  const minuteGroups = new Map<string, typeof data.minuteBars[number][]>();
  for (const bar of data.minuteBars) {
    const date = indianSessionDate(bar.timestamp), group = minuteGroups.get(date) ?? [];
    group.push(bar); minuteGroups.set(date, group);
  }
  for (const date of minuteDates) {
    const rawBars = minuteGroups.get(date)!;
    const bars = normalizeIndianHistoryDay(rawBars, '1m', date);
    excludedOutOfSessionBars += rawBars.length - bars.length;
    validateIndianHistoryDay(bars, '1m', date);
    await archive.write({ version: 1, source, symbol: '^NSEI', interval: '1m', date, fetchedAt: data.provenance.retrievedAt, bars });
    writtenDays++;
  }
  return { source, dailyCalendarStart, dailyCalendarEnd, minuteSessions: minuteDates.length, writtenDays, excludedOutOfSessionBars };
}
