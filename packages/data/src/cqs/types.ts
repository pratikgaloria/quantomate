import { Bar } from '@quantomate/core';
import { CQSAflSnapshot, CQSSessionSchedule } from '@quantomate/library';

export interface CQSDailyHistory {
  readonly sessionDate: string;
  readonly bar: Bar;
}

export type CQSMacroPolicy = { readonly basis: 'baseline-mixed' }
  | { readonly basis: 'provider-daily'; readonly seedDate: string };

/** Complete provider calendar, including the macro seed interval, not guessed weekdays. */
export interface CQSDailyCalendar {
  readonly startDate: string;
  readonly endDate: string;
  readonly tradingDates: readonly string[];
}

export interface PrepareCQSRequest {
  readonly macroPolicy?: CQSMacroPolicy;
  readonly dailyCalendar?: CQSDailyCalendar;
  readonly minuteBars: readonly Bar[];
  /** Explicit normal trading dates represented by the minute source, including warmup. */
  readonly tradingDates: readonly string[];
  readonly dailyHistory: readonly CQSDailyHistory[];
  readonly startDate: string;
  readonly endDate: string;
}

export interface PreparedCQSData {
  readonly sessions: readonly CQSSessionSchedule[];
  readonly minuteBars: readonly Bar[];
  readonly decisionTimes: readonly number[];
  readonly dailyReconciliation: readonly { sessionId: string; maximumPriceDifference: number }[];
  snapshotAt(timestamp: number): Omit<CQSAflSnapshot, 'zoneTolerance'> | undefined;
}
