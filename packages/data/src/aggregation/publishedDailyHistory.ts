import { Bar } from '@quantomate/core';

export interface PublishedDailyBar {
  readonly sessionDate: string;
  readonly bar: Bar;
  readonly availableAt: number;
}

/** Consolidate only completed calendar weeks; publication is never earlier than any constituent. */
export function consolidatePublishedWeeks(daily: readonly PublishedDailyBar[], weekStart: (date: string) => number) {
  const groups = new Map<number, PublishedDailyBar[]>();
  for (const candle of daily) {
    const week = weekStart(candle.sessionDate), group = groups.get(week) ?? [];
    group.push(candle); groups.set(week, group);
  }
  const groupsInOrder = [...groups.entries()];
  // The initial calendar week can be truncated at the seed date.
  return groupsInOrder.slice(1).map(([week, group]) => ({
    bar: { timestamp: group[0].bar.timestamp, open: group[0].bar.open,
      high: Math.max(...group.map(candle => candle.bar.high)), low: Math.min(...group.map(candle => candle.bar.low)),
      close: group[group.length - 1].bar.close, volume: group.reduce((sum, candle) => sum + candle.bar.volume, 0) },
    availableAt: Math.max(week + 7 * 86_400_000, ...group.map(candle => candle.availableAt)),
  }));
}
