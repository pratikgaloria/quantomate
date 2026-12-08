import { createCQSSessionSchedule } from '@quantomate/library';
import { CQSDailyHistory } from '../cqs/types';
import { prepareMacroHistory } from '../cqs/macroHistory';
import { buildConfirmedTimeline, latestAvailable } from '../cqs/timeline';

const dates: string[] = [];
for (let time = Date.parse('2026-01-01'); time <= Date.parse('2026-02-10'); time += 86_400_000) {
  const date = new Date(time).toISOString().slice(0, 10);
  if ((!([0, 6].includes(new Date(time).getUTCDay())) || date === '2026-02-01') && date !== '2026-01-26') dates.push(date);
}
const history: CQSDailyHistory[] = dates.map((sessionDate, index) => ({ sessionDate, bar: {
  timestamp: Date.parse(sessionDate), open: 100 + index, high: 110 + index, low: 90 + index, close: 102 + index, volume: 1,
} }));
const calendar = { startDate: '2026-01-01', endDate: '2026-02-10', tradingDates: dates };
const policy = { basis: 'provider-daily' as const, seedDate: '2026-01-01' };
const at = (date: string, time = '09:15') => Date.parse(`${date}T${time}:00+05:30`);

describe('Published daily/weekly policy and fixed macro seeding', () => {
  test('releases only at the next observed session open, including holidays and a Sunday session', () => {
    const macro = prepareMacroHistory(history, policy, calendar);
    const daily = buildConfirmedTimeline(macro.daily), weekly = buildConfirmedTimeline(macro.weekly);
    expect(latestAvailable(daily, at('2026-01-23', '15:30'))!.bar.timestamp).toBe(at('2026-01-22'));
    expect(latestAvailable(daily, at('2026-01-27'))!.bar.timestamp).toBe(at('2026-01-23'));
    const previousWeek = macro.weekly.find(candle => candle.bar.timestamp === at('2026-01-19'))!;
    expect(previousWeek.availableAt).toBe(at('2026-01-27'));
    expect(latestAvailable(weekly, at('2026-01-27') - 1)!.bar.timestamp).not.toBe(at('2026-01-19'));
    expect(latestAvailable(weekly, at('2026-01-27'))!.bar.close).toBe(history.find(day => day.sessionDate === '2026-01-23')!.bar.close);
    expect(latestAvailable(daily, at('2026-02-01'))!.bar.timestamp).toBe(at('2026-01-30'));
    const budgetWeek = macro.weekly.find(candle => candle.bar.timestamp === at('2026-01-27'))!;
    expect(budgetWeek.availableAt).toBe(at('2026-02-02'));
    expect(budgetWeek.bar.close).toBe(history.find(day => day.sessionDate === '2026-02-01')!.bar.close);
    expect(macro.daily.at(-1)!.availableAt).toBe(Infinity);
    expect(latestAvailable(daily, createCQSSessionSchedule('2026-02-10').closeTime)!.bar.timestamp).toBe(at('2026-02-09'));
  });

  test('has identical seeded state on prefixes and rejects missing or inconsistent calendar coverage', () => {
    const full = prepareMacroHistory(history, policy, calendar);
    const cutoff = '2026-02-02', prefixHistory = history.filter(day => day.sessionDate <= cutoff);
    const prefix = prepareMacroHistory(prefixHistory, policy, { ...calendar, endDate: cutoff, tradingDates: dates.filter(date => date <= cutoff) });
    for (const time of [at('2026-01-23', '15:30'), at('2026-01-27'), at('2026-02-02', '10:00')]) {
      for (const frame of ['daily', 'weekly'] as const) {
        expect(latestAvailable(buildConfirmedTimeline(prefix[frame]), time)).toEqual(latestAvailable(buildConfirmedTimeline(full[frame]), time));
      }
    }
    expect(() => prepareMacroHistory(history.slice(1), policy, calendar)).toThrow('exactly match');
    expect(() => prepareMacroHistory(history, policy)).toThrow('complete daily calendar');
    expect(() => prepareMacroHistory(history, { ...policy, seedDate: '2025-12-31' }, calendar)).toThrow('covering that seed');
    expect(() => prepareMacroHistory(history.map((day, i) => i === 3 ? { ...day, bar: { ...day.bar, close: NaN } } : day), policy, calendar)).toThrow('Invalid provider');
  });
});
