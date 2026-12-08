import { calculatePivotLevels, PivotLevels, PivotSource } from '../pivotLevels';
import { classifyCQSSubtrend } from './classification';
import { CQSFlow, CQSLocation, CQSPointer, CQSSecondaryTrend } from './types';

type Bands = Pick<PivotLevels, 'pivot' | 'resistance1' | 'support1'>;

export interface CQSAflCycleState {
  readonly levels?: PivotLevels;
  readonly bands?: Bands;
  readonly pointer?: CQSPointer;
  readonly trend?: CQSSecondaryTrend;
  readonly location?: CQSLocation;
  readonly flow?: CQSFlow;
  readonly subtrend?: ReturnType<typeof classifyCQSSubtrend>;
  readonly reversal?: -1 | 0 | 1;
}

function averageBands(current: PivotLevels, previous: PivotLevels, earlier: PivotLevels): Bands {
  return {
    pivot: (current.pivot + previous.pivot + earlier.pivot) / 3,
    resistance1: (current.resistance1 + previous.resistance1 + earlier.resistance1) / 3,
    support1: (current.support1 + previous.support1 + earlier.support1) / 3,
  };
}

function locate(close: number, bands: Bands): CQSLocation | undefined {
  if (close > bands.resistance1) return 4;
  if (close < bands.resistance1 && close > bands.pivot) return 3;
  if (close < bands.pivot && close > bands.support1) return 2;
  if (close < bands.support1) return 1;
  return undefined;
}

/**
 * Index i describes the period after i completed candles. The final row
 * describes the next period and is identical if more candles arrive.
 */
export function calculateCQSAflCycle(candles: readonly PivotSource[]): CQSAflCycleState[] {
  const levels = candles.map(calculatePivotLevels);
  const bands = levels.map((bar, i) => i >= 2 ? averageBands(bar, levels[i - 1], levels[i - 2]) : undefined);
  const states: CQSAflCycleState[] = [{}];
  let lastUp = -1;
  let lastDown = -1;
  let flow: CQSFlow | undefined;
  let lastReversal: -1 | 0 | 1 = 0;

  for (let i = 1; i <= candles.length; i++) {
    const bar = candles[i - 1];
    const previous = candles[i - 2];
    const previousPointer = states[i - 1].pointer;
    let reversal: CQSAflCycleState['reversal'];
    if (previousPointer !== undefined && previous) {
      const raw = previousPointer === 1 && bar.low > previous.low && bar.close > previous.high ? 1
        : previousPointer === -1 && bar.high < previous.high && bar.close < previous.low ? -1 : 0;
      reversal = raw === lastReversal ? 0 : raw;
      if (raw !== 0) lastReversal = raw;
    }

    if (i >= 3) {
      if (bar.close > levels[i - 2].resistance1 && previous.close <= levels[i - 3].resistance1) lastUp = i;
      if (bar.close < levels[i - 2].support1 && previous.close >= levels[i - 3].support1) lastDown = i;
    }
    const pointer = i >= 3 ? (lastUp > lastDown ? 1 : -1) : undefined;
    const currentBands = bands[i - 1];
    const location = currentBands ? locate(bar.close, currentBands) : undefined;
    const previousLocation = states[i - 1].location;
    if (location !== undefined && previousLocation !== undefined && location !== previousLocation) {
      flow = location > previousLocation ? 1 : -1;
    }

    let trend: CQSSecondaryTrend | undefined;
    if (i >= 6) {
      const comparisons = [1, 2, 3].map(offset => candles[i - offset].close - bands[i - offset - 1]!.pivot);
      trend = comparisons.every(value => value > 0) ? 1 : comparisons.every(value => value < 0) ? -1 : 0;
    }
    const subtrend = pointer !== undefined && trend !== undefined ? classifyCQSSubtrend(pointer, trend) : undefined;
    states.push({ levels: levels[i - 1], bands: currentBands, pointer, trend, location, flow, subtrend, reversal });
  }
  return states;
}
