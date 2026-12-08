import { PivotLevels, PivotSource } from '../../indicators/pivotLevels';
import { CQSState } from '../../indicators/cqs';
import { CQSSessionSchedule } from './sessionSchedule';

export type CQSSetup = 'opening-drive-long' | 'opening-breakdown-short' | 'early-spring-long'
  | 'daily-ceiling-short' | 'daily-floor-long' | 'hourly-breakout-long' | 'hourly-rejection-short';

export interface CQSCompletedCandle extends PivotSource {
  readonly startTime: number;
  readonly endTime: number;
  readonly sessionId: string;
}

/** Active levels and last confirmed state are deliberately separate. */
export interface CQSFrameView {
  readonly levels: PivotLevels;
  readonly confirmed?: CQSState;
}

export interface CQSSnapshot {
  readonly timestamp: number;
  readonly price: number;
  readonly session: CQSSessionSchedule;
  readonly openingPrice: number;
  readonly openingHourlyLevels: PivotLevels;
  readonly weekly: CQSFrameView;
  readonly daily: CQSFrameView;
  readonly hourly: CQSFrameView & { readonly observed?: PivotSource };
  readonly tenMinute: CQSFrameView & { readonly completed: readonly CQSCompletedCandle[] };
  /** Levels here belong to the JUST CLOSED decision candle, not the next Q candle. */
  readonly twoMinute: CQSState;
}

export interface CQSPositionData {
  readonly setup: CQSSetup;
  readonly target1: number;
  readonly target2: number;
  readonly target1Reached: boolean;
}

export interface CQSParameters {
  readonly entryTrigger?: 'persistent' | 'setup-edge';
  readonly target1Booking?: 'none' | 'half';
  readonly quantityStep?: number;
  readonly direction?: 'long' | 'short' | 'both';
  readonly stopBufferPoints?: number;
  readonly touchTolerancePoints?: number;
  readonly minimumBreakoutRoomPoints?: number;
  readonly trailingActivationPoints?: number;
  readonly enabledSetups?: readonly CQSSetup[];
}

export interface CQSEntryCandidate {
  readonly setup: CQSSetup;
  readonly direction: 'long' | 'short';
  readonly initialStop: number;
  readonly trailingStop: number;
  readonly target1: number;
  readonly target2: number;
}
