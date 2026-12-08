import { Bar } from '@quantomate/core';
import { createCQSSessionSchedule } from '@quantomate/library';
import { aggregateBars } from '../aggregation';

const MINUTE_MS = 60_000;
const session = createCQSSessionSchedule('2026-10-30');
const sourceBars: Bar[] = Array.from({ length: 375 }, (_, index) => ({
  timestamp: session.openTime + index * MINUTE_MS,
  open: 100 + index, high: 102 + index, low: 99 + index, close: 101 + index, volume: 1,
}));
const aggregate = (asOf = session.closeTime, bars = sourceBars, windows = session.tenMinute) =>
  aggregateBars({ sourceBars: bars, windows, sourceIntervalMs: MINUTE_MS, asOf });

describe('Session-aware OHLC preparation for CQS', () => {
  test('covers one normal session with exact short opening bars and synchronized closes', () => {
    expect([session.twoMinute.length, session.tenMinute.length, session.hourly.length]).toEqual([188, 38, 7]);
    const decisionCloses = new Set(session.twoMinute.map(window => window.endTime));
    for (const windows of [session.twoMinute, session.tenMinute, session.hourly]) {
      expect(windows[0].startTime).toBe(session.openTime);
      expect(windows[windows.length - 1].endTime).toBe(session.closeTime);
      expect(windows.reduce((total, window) => total + window.endTime - window.startTime, 0)).toBe(375 * MINUTE_MS);
      windows.forEach((window, index) => {
        expect(decisionCloses.has(window.endTime)).toBe(true);
        if (index > 0) expect(window.startTime).toBe(windows[index - 1].endTime);
      });
    }
    expect(new Date(session.openTime).toISOString()).toBe('2026-10-30T03:45:00.000Z');
    expect(new Date(session.hourly[0].endTime).toISOString()).toBe('2026-10-30T04:30:00.000Z');
    expect(new Date(session.entryCutoffTime).toISOString()).toBe('2026-10-30T09:31:00.000Z');
    expect(new Date(session.squareOffTime).toISOString()).toBe('2026-10-30T09:50:00.000Z');
    expect(() => createCQSSessionSchedule('2026-10-31')).toThrow('weekends');
    expect(() => createCQSSessionSchedule('2026-02-30')).toThrow('Invalid');
    expect(() => createCQSSessionSchedule('2026-10-30T00:00:00Z')).toThrow();
    expect(aggregate()[0].bar).toEqual({ timestamp: session.openTime, open: 100, high: 106, low: 99, close: 105, volume: 5 });
    const hours = aggregate(session.closeTime, sourceBars, session.hourly);
    expect(hours[0].bar).toMatchObject({ open: 100, high: 146, low: 99, close: 145, volume: 45 });
    expect(hours[6].bar?.volume).toBe(30);
  });

  test('exposes observed ranges separately and cannot publish a future completed candle', () => {
    const asOf = session.openTime + 3 * MINUTE_MS;
    const earlier = aggregate(asOf);
    expect(earlier[0]).toMatchObject({ coverage: 'pending', observedSourceBars: 3, missingSourceBars: 0, availableAt: session.tenMinute[0].endTime });
    expect(earlier[0].bar).toBeUndefined();
    expect(earlier[0].observedBar).toMatchObject({ open: 100, high: 104, low: 99, close: 103, volume: 3 });
    expect(earlier[1].observedBar).toBeUndefined();
    // Same as-of result whether or not the caller possesses future source rows.
    expect(aggregate(asOf, sourceBars.slice(0, 3))).toEqual(earlier);
    const atBoundary = aggregate(session.tenMinute[0].endTime);
    expect(atBoundary[0].coverage).toBe('complete');
    expect(atBoundary[1].observedBar).toBeUndefined();
    expect(aggregate(session.closeTime)[0]).toEqual(atBoundary[0]);
  });

  test('does not fabricate missing candles and rejects ambiguous chronology or OHLC', () => {
    const missingMinute = sourceBars.filter((_, index) => index !== 2);
    expect(aggregate(session.closeTime, missingMinute)[0]).toMatchObject({ coverage: 'incomplete', missingSourceBars: 1, observedSourceBars: 4 });
    expect(aggregate(session.closeTime, missingMinute)[0].bar).toBeUndefined();
    expect(aggregate(session.closeTime, [])[0]).toMatchObject({ coverage: 'incomplete', missingSourceBars: 5 });
    expect(() => aggregate(session.closeTime, [sourceBars[0], sourceBars[0]])).toThrow('unique');
    expect(() => aggregate(session.closeTime, [...sourceBars].reverse())).toThrow('increasing');
    expect(() => aggregate(session.closeTime, [{ ...sourceBars[0], high: 0 }])).toThrow('OHLCV');
    expect(() => aggregate(session.closeTime, sourceBars, [session.tenMinute[0], session.tenMinute[0]])).toThrow('non-overlapping');
  });

  test('keeps the previous final half-hour separate across a weekend and respects the next session boundary', () => {
    const monday = createCQSSessionSchedule('2026-11-02');
    const mondayBars = sourceBars.map(bar => ({ ...bar, timestamp: bar.timestamp + monday.openTime - session.openTime }));
    const windows = [...session.hourly, ...monday.hourly];
    const result = aggregateBars({
      sourceBars: [...sourceBars, ...mondayBars], windows,
      sourceIntervalMs: MINUTE_MS, asOf: monday.openTime + 5 * MINUTE_MS,
    });
    expect(result[6]).toMatchObject({ coverage: 'complete', expectedSourceBars: 30, missingSourceBars: 0 });
    expect(result[6].bar).toMatchObject({ open: 445, high: 476, low: 444, close: 475, volume: 30 });
    expect(result[7]).toMatchObject({ coverage: 'pending', observedSourceBars: 5, missingSourceBars: 0 });
    expect(result[7].bar).toBeUndefined();
    expect(result[7].observedBar).toMatchObject({ open: 100, close: 105, volume: 5 });
    expect(result[7].window.sessionId).toBe('2026-11-02');
  });
});
