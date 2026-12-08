import { PrepareCQSRequest, CQSMacroPolicy } from '@quantomate/data';
import { createCQSHistoryAccess, CQSHistorySelection } from './historyAccess';
import { loadCQSHistory } from './historyLoader';

export interface CQSDataSet extends PrepareCQSRequest {
  readonly provenance: {
    source: string; symbol: string; retrievedAt: string; calendar: string;
    archive?: { provider: string; dailyCacheHits: number; minuteCacheHits: number;
      fetchedDailyDates: number; fetchedMinuteDates: number; requests: number };
  };
}

export function validateCQSDateRange(startDate: string, endDate: string): void {
  const valid = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date)
    && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
  if (!valid(startDate) || !valid(endDate) || endDate < startDate) throw new Error('CQS requires an ordered YYYY-MM-DD date range');
}

/** Explicit, isolated research sources with persistent coverage-aware reuse. */
export async function fetchCQSMarketData(symbol: string, startDate: string, endDate: string, selection: CQSHistorySelection = 'auto',
  macroPolicy: CQSMacroPolicy = { basis: 'baseline-mixed' }): Promise<CQSDataSet> {
  validateCQSDateRange(startDate, endDate);
  if (!['auto', 'kite', 'yahoo', 'cache'].includes(selection)) throw new Error('CQS history source must be auto, kite, yahoo or cache');
  if (!['^NSEI', 'NIFTY 50', 'NIFTY50', 'NSEI'].includes(symbol.trim().toUpperCase())) throw new Error('CQS phase one supports NIFTY 50 (^NSEI) underlying research');
  const dependencies = createCQSHistoryAccess();
  return loadCQSHistory('^NSEI', startDate, endDate, selection, { ...dependencies, archiveKey: dependencies.archive.directory }, macroPolicy);
}
