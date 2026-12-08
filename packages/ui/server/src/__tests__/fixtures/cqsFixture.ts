import { Bar } from '@quantomate/core';
import { createCQSSessionSchedule } from '@quantomate/library';
import { CQSDataSet } from '../../services/cqs/marketData';

/** Synthetic OHLC with a morning drive and later reversal; never presented as market history. */
export function createCQSResearchFixture(): CQSDataSet {
  const dailyHistory: CQSDataSet['dailyHistory'][number][] = [];
  for (let time = Date.parse('2026-08-03'); time <= Date.parse('2026-10-28'); time += 86_400_000) {
    const date = new Date(time);
    if ([0, 6].includes(date.getUTCDay())) continue;
    const sessionDate = date.toISOString().slice(0, 10);
    dailyHistory.push({ sessionDate, bar: { timestamp: time, open: 10_000, high: 10_150, low: 9850, close: 10_000, volume: 0 } });
  }
  const tradingDates = ['2026-10-29', '2026-10-30'];
  const minuteBars: Bar[] = tradingDates.flatMap((date, sessionIndex) => {
    const session = createCQSSessionSchedule(date);
    return Array.from({ length: 375 }, (_, index) => {
      const price = sessionIndex === 0 ? (index < 200 ? 10_000 + Math.sin(index / 10) * 100 : 10_000)
        : (index < 180 ? 10_020 + index * 0.5 : 10_110 - (index - 180) * 0.7);
      return { timestamp: session.openTime + index * 60_000, open: price,
        high: price + 0.1, low: price - 0.1, close: price + 0.05, volume: 0 };
    });
  });
  return { minuteBars, dailyHistory, tradingDates, startDate: '2026-10-30', endDate: '2026-10-30',
    provenance: { source: 'synthetic-feature-fixture', symbol: '^NSEI', retrievedAt: '2026-10-31T00:00:00Z', calendar: 'Explicit synthetic normal-session dates' } };
}
