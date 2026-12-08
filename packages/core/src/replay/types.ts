import { Bar } from '../types';

export interface ReplayMarketView {
  readonly length: number;
  at(index: number): Readonly<Bar> | undefined;
}

export interface ReplayPosition<PositionData> {
  readonly id: string;
  readonly direction: 'long' | 'short';
  /** Currently open quantity; a closed position summary restores original entry quantity. */
  readonly quantity: number;
  readonly entryPrice: number;
  readonly entryTime: number;
  readonly protectiveStop?: number;
  readonly data: Readonly<PositionData>;
}

export type ReplayDecision<PositionData> =
  | { readonly action: 'idle'; readonly reason?: string }
  | {
    readonly action: 'entry'; readonly direction: 'long' | 'short';
    readonly protectiveStop?: number;
    readonly entryPriceBounds?: { readonly minimumExclusive: number; readonly maximumExclusive: number };
    readonly data: Readonly<PositionData>; readonly reason: string;
  }
  | { readonly action: 'exit'; readonly reason: string }
  | { readonly action: 'manage'; readonly protectiveStop: number; readonly data: Readonly<PositionData>;
      readonly reduce?: { readonly quantity: number; readonly reason: string } };

export interface ReplayContext<PositionData> {
  readonly asOf: number;
  readonly market: ReplayMarketView;
  readonly position?: ReplayPosition<PositionData>;
  readonly equity: number;
}

export interface ReplayStrategy<PositionData> {
  readonly name: string;
  evaluate(context: ReplayContext<PositionData>): ReplayDecision<PositionData>;
}

export interface ReplaySession {
  readonly sessionId: string;
  readonly openTime: number;
  readonly closeTime: number;
  readonly entryStartTime: number;
  readonly entryCutoffTime: number;
  readonly squareOffTime: number;
}

export interface ReplaySettings {
  readonly protectiveStopMode?: 'intrabar' | 'strategy-close';
  /** Required for partial reductions; all quantities must be aligned to this step. */
  readonly quantityStep?: number;
  readonly initialCapital: number;
  readonly quantity: number;
  readonly sourceIntervalMs: number;
  readonly slippageRate: number;
  readonly commissionPerOrder: number;
  readonly commissionPerUnit: number;
  readonly decisionTimes: readonly number[];
  readonly sessions: readonly ReplaySession[];
}

export interface ReplayFill {
  readonly orderId: string;
  readonly positionId: string;
  readonly action: 'entry' | 'exit';
  readonly direction: 'long' | 'short';
  readonly quantity: number;
  readonly price: number;
  readonly timestamp: number;
  readonly reason: string;
  readonly commission: number;
  readonly slippage: number;
  /** OHLC cannot identify the exact intrabar crossing time. */
  readonly timing: 'open' | 'intrabar';
}

export interface ReplayClosedPosition<PositionData> {
  /** Original entry quantity with final management state; totals include all exit legs. */
  readonly position: ReplayPosition<PositionData>;
  /** Final exit fill price, not a volume-weighted price when reductions occurred. */
  readonly exitPrice: number;
  readonly exitTime: number;
  readonly exitReason: string;
  readonly grossProfit: number;
  readonly netProfit: number;
  readonly commission: number;
}

export interface ReplayDiagnostic {
  readonly timestamp: number;
  readonly code: string;
  readonly message: string;
}

export interface ReplayOrderEvent {
  readonly orderId: string;
  readonly timestamp: number;
  readonly action: 'entry' | 'exit';
  readonly status: 'queued' | 'filled' | 'cancelled';
  readonly reason: string;
}

export interface ReplayReport<PositionData> {
  readonly executionPolicy: 'next-open-protective-stop-v1' | 'next-open-protective-stop-partials-v2' | 'next-open-strategy-close-stop';
  readonly strategy: string;
  readonly settings: ReplaySettings;
  readonly status: 'complete' | 'incomplete';
  readonly initialCapital: number;
  readonly finalCash: number;
  readonly finalEquity: number;
  readonly netProfit: number;
  readonly totalCommissions: number;
  readonly totalSlippage: number;
  readonly openPosition?: ReplayPosition<PositionData>;
  readonly positions: readonly ReplayClosedPosition<PositionData>[];
  readonly fills: readonly ReplayFill[];
  readonly orders: readonly ReplayOrderEvent[];
  readonly equity: readonly { timestamp: number; value: number }[];
  readonly diagnostics: readonly ReplayDiagnostic[];
}
