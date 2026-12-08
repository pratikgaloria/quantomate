import { Bar } from '@quantomate/core';

export type HistoricalInterval = '1m' | '1d';
export interface HistoricalSource {
  readonly id: string;
  readonly maximumDays: Readonly<Record<HistoricalInterval, number>>;
  fetch(symbol: string, interval: HistoricalInterval, startDate: string, endDate: string): Promise<readonly Bar[]>;
}

export interface ArchivedHistoryDay {
  readonly version: 1;
  readonly source: string;
  readonly symbol: string;
  readonly interval: HistoricalInterval;
  readonly date: string;
  readonly fetchedAt: string;
  /** Empty daily rows represent non-trading dates in a successful daily range. */
  readonly bars: readonly Bar[];
}

export interface HistoryArchive {
  read(source: string, symbol: string, interval: HistoricalInterval, date: string): Promise<ArchivedHistoryDay | undefined>;
  write(day: ArchivedHistoryDay): Promise<void>;
}

/** Exchange-specific rules are injected; the range loader owns no exchange clock. */
export interface HistoricalCalendarPolicy {
  dateOf(timestamp: number): string;
  completedAt(date: string): number;
  isNonTradingWeekend(date: string): boolean;
  normalizeDay(bars: readonly Bar[], interval: HistoricalInterval, date: string): readonly Bar[];
  validateDay(bars: readonly Bar[], interval: HistoricalInterval, date: string): void;
}

export class HistoricalDataError extends Error {
  constructor(readonly code: 'coverage' | 'authentication' | 'permission' | 'provider' | 'archive', message: string) {
    super(message);
    this.name = 'HistoricalDataError';
  }
}
