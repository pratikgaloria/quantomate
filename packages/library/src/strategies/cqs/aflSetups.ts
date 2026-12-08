import { PivotLevels } from '../../indicators/pivotLevels';
import { CQSAflCycleState, CQSPointer } from '../../indicators/cqs';

type BreakLevels = Pick<PivotLevels, 'resistance1' | 'support1'>;

export interface CQSAflSetupInput {
  readonly close: number;
  readonly pointer?: CQSPointer;
  readonly daily: BreakLevels;
  readonly hourly: BreakLevels;
  readonly twoMinute: BreakLevels;
  /** Active 10-minute bar observed through the decision, followed by its two predecessors. */
  readonly probeBars: readonly { readonly high: number; readonly low: number }[];
  readonly zoneTolerance: number;
}

export function evaluateCQSAflSetups(input: CQSAflSetupInput): Readonly<Record<1 | 2 | 3 | 4 | -1 | -2 | -3 | -4, boolean>> {
  const { close, pointer, daily, hourly, twoMinute, probeBars, zoneTolerance } = input;
  const bars = probeBars.slice(0, 3);
  const touchedSupport = (level: number, tolerance: number) => bars.some(bar => bar.low <= level + tolerance);
  const touchedResistance = (level: number, tolerance: number) => bars.some(bar => bar.high >= level - tolerance);
  return {
    1: pointer === 1 && twoMinute.support1 > daily.support1 && touchedSupport(daily.support1, zoneTolerance),
    2: close > daily.resistance1 && twoMinute.support1 > daily.resistance1,
    3: pointer === 1 && twoMinute.support1 > hourly.support1 && touchedSupport(hourly.support1, 5),
    4: close > hourly.resistance1 && twoMinute.support1 > hourly.resistance1,
    [-1]: pointer === -1 && twoMinute.resistance1 < daily.resistance1 && touchedResistance(daily.resistance1, zoneTolerance),
    [-2]: close < daily.support1 && twoMinute.resistance1 < daily.support1,
    [-3]: pointer === -1 && twoMinute.resistance1 < hourly.resistance1 && touchedResistance(hourly.resistance1, 5),
    [-4]: close < hourly.support1 && twoMinute.resistance1 < hourly.support1,
  };
}

type PresetState = Pick<CQSAflCycleState, 'subtrend' | 'location' | 'flow'>;

export interface CQSAflPresetFrames {
  readonly weekly: PresetState;
  readonly daily: PresetState;
  readonly hourly: PresetState;
}

/** The eight per-setup gates applied by the preset AFL before setup selection. */
export function evaluateCQSAflPresetGates({ weekly, daily, hourly }: CQSAflPresetFrames):
  Readonly<Record<1 | 2 | 3 | 4 | -1 | -2 | -3 | -4, boolean>> {
  const w = weekly.location;
  const d = daily.location;
  const h = hourly.location;
  const hs = hourly.subtrend;
  const bearishWeek = weekly.subtrend === 'P DDCA' || weekly.subtrend === 'P DDDD';
  return {
    1: weekly.subtrend === 'P DUCA' && hourly.flow === 1,
    2: (w === 1 || w === 2 || w === 4) && (hs === 'P DUCA' || hs === 'P DDDD') && (h === 1 || h === 2 || h === 3),
    3: w === 1 && daily.flow === 1 && (h === 1 || h === 3),
    4: (d === 1 || d === 2) && (hs === 'P DUDU' || hs === 'P DUCA') && (h === 3 || h === 4),
    [-1]: d === 3 && (hs === 'P DUCA' || hs === 'P DDCA' || hs === 'P DDDD') && (h === 1 || h === 2),
    [-2]: d === 1 && (h === 1 || h === 2 || h === 3) && hourly.flow === 1,
    [-3]: bearishWeek && (daily.subtrend === 'P DUCA' || daily.subtrend === 'P DDCA') && (hs === 'P DUDU' || hs === 'P DUCA'),
    [-4]: bearishWeek && (d === 1 || d === 2 || d === 3) && (hs === 'P DUDU' || hs === 'P DDCA'),
  };
}

const SUBTREND_BY_CODE = ['P DUDU', 'P DUCA', 'P DUDD', 'P DDDU', 'P DDCA', 'P DDDD'] as const;

export interface CQSAflFrameFilter {
  readonly subtrends?: readonly number[];
  readonly locations?: readonly number[];
  readonly flow?: -1 | 0 | 1;
}

export interface CQSAflMarketFilters {
  readonly weekly?: CQSAflFrameFilter;
  readonly daily?: CQSAflFrameFilter;
  readonly hourly?: CQSAflFrameFilter;
}

export function passesCQSAflMarketGate(frames: CQSAflPresetFrames, filters: CQSAflMarketFilters): boolean {
  return (['weekly', 'daily', 'hourly'] as const).every(frame => {
    const filter = filters[frame];
    if (!filter) return true;
    const state = frames[frame];
    return (!filter.subtrends?.length || filter.subtrends.some(code => SUBTREND_BY_CODE[code - 1] === state.subtrend))
      && (!filter.locations?.length || (state.location !== undefined && filter.locations.includes(state.location)))
      && (!filter.flow || state.flow === filter.flow);
  });
}
