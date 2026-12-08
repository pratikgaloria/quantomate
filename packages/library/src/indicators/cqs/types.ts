import { PivotLevels, PivotSource } from '../pivotLevels';

export type CQSPointer = 1 | -1;
export type CQSSecondaryTrend = 1 | 0 | -1;
export type CQSFlow = 1 | -1;
export type CQSLocation = 1 | 2 | 3 | 4;
export type CQSSubtrend = 'P DUDU' | 'P DUCA' | 'P DUDD' | 'P DDDU' | 'P DDCA' | 'P DDDD';

/** Confirmed state of one candle, calculated against the preceding candle. */
export interface CQSState {
  readonly levels: PivotLevels;
  readonly prices: PivotSource;
  readonly primaryPointer: CQSPointer;
  readonly secondaryTrend: CQSSecondaryTrend;
  readonly subtrend: CQSSubtrend;
  readonly location: CQSLocation;
  readonly flow: CQSFlow;
}
