import { Bar } from '@quantomate/core';

/** Exchange/calendar policy supplies UTC half-open windows; aggregator is timezone agnostic. */
export interface AggregationWindow {
  readonly sessionId: string;
  readonly startTime: number;
  readonly endTime: number;
}

/** Distinguishes a complete tradable candle from a developing observed range. */
export interface AggregatedWindow {
  readonly window: AggregationWindow;
  readonly availableAt: number;
  readonly expectedSourceBars: number;
  readonly observedSourceBars: number;
  readonly missingSourceBars: number;
  readonly coverage: 'pending' | 'complete' | 'incomplete';
  readonly bar?: Readonly<Bar>;
  readonly observedBar?: Readonly<Bar>;
}
