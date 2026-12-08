import {
  coalesceHistoryRequest, HistoricalDataError, HistoricalSource, HistoryArchive,
  indianSessionDate, INDIAN_NORMAL_HISTORY_CALENDAR, loadHistoricalRange, shiftHistoryDate,
  CQSMacroPolicy,
} from '@quantomate/data';
import type { CQSHistorySelection } from './historyAccess';
import type { CQSDataSet } from './marketData';
import { resolveCQSMacroPolicy } from './macroPolicy';

export interface CQSHistoryDependencies {
  readonly archive: HistoryArchive;
  readonly archiveKey: string;
  readonly kite: HistoricalSource;
  readonly yahoo: HistoricalSource;
  readonly getCredentials: () => Promise<unknown>;
  readonly now?: number;
}

/** One complete source per run, including the daily calendar and older macro warmup. */
export async function loadCQSHistory(
  symbol: string, startDate: string, endDate: string, selection: CQSHistorySelection, dependencies: CQSHistoryDependencies,
  requestedMacroPolicy: CQSMacroPolicy = { basis: 'baseline-mixed' }
): Promise<CQSDataSet> {
  const macroPolicy = resolveCQSMacroPolicy(requestedMacroPolicy.basis,
    requestedMacroPolicy.basis === 'provider-daily' ? requestedMacroPolicy.seedDate : undefined);
  const dailyStart = macroPolicy.basis === 'provider-daily' ? macroPolicy.seedDate : shiftHistoryDate(startDate, -120);
  if (dailyStart >= startDate) throw new HistoricalDataError('coverage', 'Macro seed must precede the backtest start and provide several complete weeks of warmup');
  const now = dependencies.now ?? Date.now();
  if (endDate > indianSessionDate(now)) throw new HistoricalDataError('coverage', 'CQS end date cannot be in the future');
  const loadFrom = async (source: HistoricalSource, cacheOnly: boolean): Promise<CQSDataSet> => {
    const daily = await loadHistoricalRange({ source, archive: dependencies.archive, symbol, interval: '1d',
      startDate: dailyStart, endDate, cacheOnly, now,
      calendar: INDIAN_NORMAL_HISTORY_CALENDAR });
    const calendar = daily.days.filter(day => day.bars.length).map(day => day.date);
    const warmupDates = calendar.filter(date => date < startDate).slice(-2);
    if (warmupDates.length < 2) throw new HistoricalDataError('coverage', 'CQS history needs at least two preceding trading sessions in its daily calendar');
    const minuteStart = warmupDates[0];
    const tradingDates = calendar.filter(date => date >= minuteStart);
    if (!tradingDates.some(date => date >= startDate)) throw new HistoricalDataError('coverage', 'No completed trading sessions in the requested CQS date range');
    const minutes = await loadHistoricalRange({ source, archive: dependencies.archive, symbol, interval: '1m',
      startDate: minuteStart, endDate, requiredDates: tradingDates, cacheOnly, now,
      calendar: INDIAN_NORMAL_HISTORY_CALENDAR });
    const fetchedAt = [...daily.days, ...minutes.days].reduce((latest, day) => day.fetchedAt > latest ? day.fetchedAt : latest, '');
    return {
      minuteBars: minutes.days.flatMap(day => [...day.bars]),
      dailyHistory: daily.days.flatMap(day => day.bars.map(bar => ({ sessionDate: day.date, bar }))),
      tradingDates, startDate, endDate, macroPolicy,
      dailyCalendar: { startDate: dailyStart, endDate, tradingDates: calendar },
      provenance: {
        source: source.id === 'kite' ? 'Kite historical archive' : source.id === 'yahoo' ? 'Yahoo Finance archive' : 'Imported historical archive',
        symbol, retrievedAt: fetchedAt, calendar: `${source.id} daily session calendar, verified against complete normal-session minute coverage`,
        archive: { provider: source.id, dailyCacheHits: daily.cacheHits, minuteCacheHits: minutes.cacheHits,
          fetchedDailyDates: daily.fetchedDays, fetchedMinuteDates: minutes.fetchedDays, requests: daily.requests + minutes.requests },
      },
    };
  };
  const imported: HistoricalSource = { id: 'import', maximumDays: { '1m': 30, '1d': 180 },
    fetch: async () => { throw new HistoricalDataError('coverage', 'Imported archive is incomplete; import a verified dataset covering the requested range and warmup'); } };
  const key = `${dependencies.archiveKey}:${symbol}:${startDate}:${endDate}:${selection}:${JSON.stringify(macroPolicy)}`;
  return coalesceHistoryRequest(key, async () => {
    if (selection === 'auto' || selection === 'cache') {
      for (const source of [dependencies.kite, dependencies.yahoo, imported]) {
        try { return await loadFrom(source, true); }
        catch (error) { if (!(error instanceof HistoricalDataError) || error.code !== 'coverage') throw error; }
      }
      if (selection === 'cache') throw new HistoricalDataError('coverage', 'No single archived source covers this range and its warmup. Fetch Kite history or import a verified dataset first');
    }
    if (selection === 'kite') return loadFrom(dependencies.kite, false);
    if (selection === 'yahoo') return loadFrom(dependencies.yahoo, false);
    try { await dependencies.getCredentials(); }
    catch (error) {
      try { return await loadFrom(dependencies.yahoo, false); }
      catch (yahooError) {
        if (yahooError instanceof HistoricalDataError && yahooError.code === 'coverage') throw error;
        throw yahooError;
      }
    }
    return loadFrom(dependencies.kite, false);
  });
}
