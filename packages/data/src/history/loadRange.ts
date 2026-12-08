import { Bar } from '@quantomate/core';
import { ArchivedHistoryDay, HistoricalCalendarPolicy, HistoricalDataError, HistoricalInterval, HistoricalSource, HistoryArchive } from './types';
import { historyDates } from './dates';

export interface LoadHistoricalRange {
  readonly source: HistoricalSource;
  readonly archive: HistoryArchive;
  readonly symbol: string;
  readonly interval: HistoricalInterval;
  readonly startDate: string;
  readonly endDate: string;
  /** For minute data this is the validated daily calendar, not guessed weekdays. */
  readonly requiredDates?: readonly string[];
  readonly cacheOnly?: boolean;
  readonly now?: number;
  readonly calendar: HistoricalCalendarPolicy;
}

/** Fetch missing ranges in bounded batches, preserving complete days if later batches fail. */
export async function loadHistoricalRange(request: LoadHistoricalRange) {
  const { source, archive, symbol, interval, startDate, endDate, calendar } = request;
  const dates = historyDates(startDate, endDate);
  const required = new Set(request.requiredDates ?? dates);
  if ([...required].some(date => !dates.includes(date))) throw new Error('Required history dates must be inside the requested range');
  const now = request.now ?? Date.now();
  const today = calendar.dateOf(now);
  if (endDate > today) throw new HistoricalDataError('coverage', 'Future historical dates cannot be requested');
  const records = new Map<string, ArchivedHistoryDay>();
  const missing = new Set<string>();
  for (const date of dates) {
    if (!required.has(date)) continue;
    if (calendar.completedAt(date) > now && !calendar.isNonTradingWeekend(date)) {
      throw new HistoricalDataError('coverage', `Session ${date} is not complete yet; choose an earlier end date`);
    }
    const day = await archive.read(source.id, symbol, interval, date);
    if (day) { calendar.validateDay(day.bars, interval, date); records.set(date, day); }
    else missing.add(date);
  }
  const cacheHits = records.size;
  if (request.cacheOnly && missing.size) {
    throw new HistoricalDataError('coverage', `${source.id} archive is missing ${missing.size} ${interval} dates (${[...missing].slice(0, 3).join(', ')}). Fetch/import history first`);
  }
  const maximumDays = source.maximumDays[interval];
  if (!Number.isInteger(maximumDays) || maximumDays < 1) throw new Error('Historical source must define a positive batch size');
  const batches: string[][] = [];
  let batch: string[] = [];
  const flush = () => { if (batch.length) batches.push(batch); batch = []; };
  for (const date of dates) {
    if (required.has(date) && !missing.has(date)) { flush(); continue; }
    if (!missing.has(date)) continue;
    if (batch.length && (Date.parse(date) - Date.parse(batch[0])) / 86_400_000 >= maximumDays) flush();
    batch.push(date);
  }
  flush();
  let fetchedDays = 0;
  for (const datesToFetch of batches) {
    const first = datesToFetch[0], last = datesToFetch[datesToFetch.length - 1];
    const rows = await source.fetch(symbol, interval, first, last);
    if (interval === '1d' && !rows.length && Date.parse(last) - Date.parse(first) >= 6 * 86_400_000) {
      throw new HistoricalDataError('coverage', `${source.id} returned no daily calendar for ${first}–${last}; no empty weekdays were cached`);
    }
    const byDate = new Map<string, Bar[]>();
    for (const bar of rows) {
      if (!Number.isSafeInteger(bar.timestamp)) throw new HistoricalDataError('coverage', 'Historical provider returned an invalid timestamp');
      const date = calendar.dateOf(bar.timestamp);
      if (date < first || date > last) continue;
      const group = byDate.get(date) ?? [];
      group.push({ ...bar }); byDate.set(date, group);
    }
    // Complete earlier days can be reused even if a later day is incomplete.
    for (const date of datesToFetch) {
      const rawBars = (byDate.get(date) ?? []).sort((left, right) => left.timestamp - right.timestamp);
      const bars = calendar.normalizeDay(rawBars, interval, date);
      calendar.validateDay(bars, interval, date);
      if (calendar.completedAt(date) > now && bars.length) throw new HistoricalDataError('coverage', `Session ${date} is not complete yet; choose an earlier end date`);
      const day: ArchivedHistoryDay = { version: 1, source: source.id, symbol, interval, date, bars, fetchedAt: new Date(now).toISOString() };
      await archive.write(day);
      records.set(date, day); fetchedDays++;
    }
  }
  return { days: dates.filter(date => required.has(date)).map(date => records.get(date)!), cacheHits, fetchedDays, requests: batches.length };
}
