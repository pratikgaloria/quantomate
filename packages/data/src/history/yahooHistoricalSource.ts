import YahooFinance from 'yahoo-finance2';
import { Bar } from '@quantomate/core';
import { HistoricalDataError, HistoricalInterval, HistoricalSource } from './types';
import { retryHistoricalRead } from './retry';
import { indianSessionDate, shiftHistoryDate } from './dates';

/** Strict source adapter: failures are errors, never successful empty candles. */
export class YahooHistoricalSource implements HistoricalSource {
  readonly id = 'yahoo';
  readonly maximumDays = { '1m': 5, '1d': 180 };
  private readonly client = new YahooFinance({ suppressNotices: ['yahooSurvey'] });

  async fetch(symbol: string, interval: HistoricalInterval, startDate: string, endDate: string): Promise<readonly Bar[]> {
    if (interval === '1m' && startDate < shiftHistoryDate(indianSessionDate(Date.now()), -7)) {
      throw new HistoricalDataError('coverage', 'Missing Yahoo minute dates are outside the configured recent window; choose Kite or import archived candles');
    }
    try {
      const result = await retryHistoricalRead(() => this.client.chart(symbol, {
        period1: interval === '1d' ? shiftHistoryDate(startDate, -7) : startDate,
        period2: shiftHistoryDate(endDate, 1), interval,
      }), error => {
        const message = error instanceof Error ? error.message : '';
        return /fetch failed|timeout|timed out|429|50[234]/i.test(message);
      });
      return result.quotes.filter(row => row.open != null && row.high != null && row.low != null && row.close != null)
        .map(row => ({ timestamp: new Date(row.date).getTime(), open: Number(row.open), high: Number(row.high),
          low: Number(row.low), close: Number(row.close), volume: Number(row.volume ?? 0) }));
    } catch {
      throw new HistoricalDataError('provider', 'Yahoo could not supply the requested historical range. Choose Kite for archived minute history, or import a verified dataset');
    }
  }
}
