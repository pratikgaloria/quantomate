import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  FileHistoryArchive, historyDates, HistoricalSource, loadHistoricalRange,
  INDIAN_NORMAL_HISTORY_CALENDAR, KiteHistoricalSource, HistoricalDataError,
} from '../history';
import { createCQSSessionSchedule } from '@quantomate/library';

function minuteBars(date: string) {
  const start = Date.parse(`${date}T09:15:00+05:30`);
  return Array.from({ length: 375 }, (_, index) => ({ timestamp: start + index * 60_000,
    open: 100, high: 101, low: 99, close: 100.1, volume: 1 }));
}
const now = Date.parse('2026-10-31T18:00:00Z');

describe('Persistent historical coverage and resumable fetching', () => {
  test('accepts the confirmed full-length Budget Sunday while rejecting other weekends and incomplete candles', () => {
    const calendar = INDIAN_NORMAL_HISTORY_CALENDAR;
    expect(calendar.isNonTradingWeekend('2026-02-01')).toBe(false);
    expect(() => calendar.validateDay(minuteBars('2026-02-01'), '1m', '2026-02-01')).not.toThrow();
    expect(createCQSSessionSchedule('2026-02-01').twoMinute).toHaveLength(188);
    expect(() => calendar.validateDay(minuteBars('2026-02-08'), '1m', '2026-02-08')).toThrow('weekend');
    expect(() => createCQSSessionSchedule('2026-02-08')).toThrow('weekend');
    expect(() => calendar.validateDay(minuteBars('2026-02-01').slice(1), '1m', '2026-02-01')).toThrow('375');
  });
  let directory: string;
  beforeEach(async () => { directory = await fs.mkdtemp(path.join(os.tmpdir(), 'quantomate-history-')); });
  afterEach(async () => { await fs.rm(directory, { recursive: true, force: true }); });

  test('chunks missing ranges, preserves completed days on failure and resumes without redownloading them', async () => {
    const archive = new FileHistoryArchive(directory);
    const calls: Array<[string, string]> = [];
    let incomplete = true;
    const source: HistoricalSource = { id: 'kite', maximumDays: { '1m': 2, '1d': 30 }, fetch: async (_symbol, _interval, first, last) => {
      calls.push([first, last]);
      return historyDates(first, last).filter(date => ![0, 6].includes(new Date(date).getUTCDay()))
        .flatMap(date => {
          const bars = minuteBars(date);
          const postSession = { ...bars[374], timestamp: bars[374].timestamp + 60_000 };
          return [...(incomplete && date === '2026-10-08' ? bars.slice(1) : bars), postSession];
        });
    } };
    const request = { archive, source, symbol: '^NSEI', interval: '1m' as const,
      startDate: '2026-10-05', endDate: '2026-10-09', now,
      requiredDates: historyDates('2026-10-05', '2026-10-09'), calendar: INDIAN_NORMAL_HISTORY_CALENDAR };
    await expect(loadHistoricalRange(request)).rejects.toThrow('expected 375');
    expect(calls).toEqual([['2026-10-05', '2026-10-06'], ['2026-10-07', '2026-10-08']]);
    expect(await archive.read('kite', '^NSEI', '1m', '2026-10-07')).toBeDefined();
    expect(await archive.read('kite', '^NSEI', '1m', '2026-10-08')).toBeUndefined();
    incomplete = false;
    const resumed = await loadHistoricalRange(request);
    expect(resumed.cacheHits).toBe(3);
    expect(resumed.fetchedDays).toBe(2);
    expect(calls[calls.length - 1]).toEqual(['2026-10-08', '2026-10-09']);
    const cached = await loadHistoricalRange({ ...request, cacheOnly: true });
    expect(cached.requests).toBe(0);
    expect(cached.days.map(day => day.bars)).toEqual(resumed.days.map(day => day.bars));
    expect(calls).toHaveLength(3);
  });

  test('partitions sources, prevents archive conflicts and verifies cached coverage rather than trusting a filename', async () => {
    const archive = new FileHistoryArchive(directory);
    const day = { version: 1 as const, source: 'kite', symbol: '^NSEI', interval: '1m' as const,
      date: '2026-10-05', fetchedAt: new Date(now).toISOString(), bars: minuteBars('2026-10-05') };
    await archive.write(day);
    expect(await archive.read('yahoo', '^NSEI', '1m', day.date)).toBeUndefined();
    await expect(archive.write({ ...day, bars: [{ ...day.bars[0], close: 100.2 }, ...day.bars.slice(1)] })).rejects.toThrow('Conflicting');
    expect((await archive.read('kite', '^NSEI', '1m', day.date))?.bars[0].close).toBe(100.1);
    const emptyArchive = new FileHistoryArchive(path.join(directory, 'other'));
    const source: HistoricalSource = { id: 'kite', maximumDays: { '1m': 30, '1d': 30 }, fetch: jest.fn() };
    await expect(loadHistoricalRange({ archive: emptyArchive, source, symbol: '^NSEI', interval: '1m',
      startDate: day.date, endDate: day.date, cacheOnly: true, now, calendar: INDIAN_NORMAL_HISTORY_CALENDAR })).rejects.toThrow('archive is missing');
    expect(source.fetch).not.toHaveBeenCalled();
    expect((await fs.readdir(path.join(directory, 'kite', encodeURIComponent('^NSEI'), '1m'))).some(file => file.endsWith('.tmp'))).toBe(false);
  });

  test('historical-only Kite adapter preserves exchange timestamps and stops on authentication errors', async () => {
    const fetcher = jest.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'success', data: {
      candles: [['2026-10-05T09:15:00+0530', 100, 101, 99, 100.1, 1]],
    } }), { status: 200 }));
    const source = new KiteHistoricalSource(async () => ({ apiKey: 'test-history-key', accessToken: 'test-token' }), { symbol: '^NSEI', token: 256265 }, fetcher);
    expect(await source.fetch('^NSEI', '1m', '2026-10-05', '2026-10-05')).toEqual(minuteBars('2026-10-05').slice(0, 1));
    expect(String(fetcher.mock.calls[0][0])).toContain('/256265/minute');
    const expiredFetch = jest.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'error', error_type: 'TokenException' }), { status: 403 }));
    const expired = new KiteHistoricalSource(async () => ({ apiKey: 'expired-test-key', accessToken: 'expired-test-token' }), { symbol: '^NSEI', token: 256265 }, expiredFetch);
    await expect(expired.fetch('^NSEI', '1m', '2026-10-05', '2026-10-05')).rejects.toMatchObject({ code: 'authentication' });
    expect(expiredFetch).toHaveBeenCalledTimes(1);
    expect(HistoricalDataError).toBeDefined();
  });
});
