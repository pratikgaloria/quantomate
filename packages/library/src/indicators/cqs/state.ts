import { calculatePivotLevels, PivotLevels, PivotSource, validatePivotSource } from '../pivotLevels';
import { calculateCQSPointer, calculateCQSSecondaryTrend, classifyCQSLocation, classifyCQSSubtrend } from './classification';
import { CQSFlow, CQSPointer, CQSState } from './types';

/**
 * Version-one symmetric FLOW interpretation. A breakout takes precedence,
 * then rising support, then falling resistance; otherwise carry forward.
 */
export function calculateCQSFlow(
  price: number,
  levels: PivotLevels,
  pointer: CQSPointer,
  previousState?: CQSState
): CQSFlow {
  if (price > levels.resistance1) return 1;
  if (price < levels.support1) return -1;
  if (previousState) {
    if (levels.support1 > previousState.levels.support1 && (pointer === 1 || price >= levels.pivot)) return 1;
    if (levels.resistance1 < previousState.levels.resistance1 && (pointer === -1 || price < levels.pivot)) return -1;
    return previousState.flow;
  }
  return pointer;
}

/**
 * Pure one-candle update shared by batch calculation and chronological replay.
 * Call only when currentBar is complete. The caller owns chronology/session
 * validity and supplies the state immediately preceding currentBar, if any.
 */
export function calculateCQSState(
  previousBar: PivotSource,
  currentBar: PivotSource,
  previousState?: CQSState
): CQSState {
  validatePivotSource(currentBar);
  const levels = calculatePivotLevels(previousBar);
  const seedPointer = previousState?.primaryPointer ?? (currentBar.close >= levels.pivot ? 1 : -1);
  const primaryPointer = calculateCQSPointer(currentBar.close, levels, seedPointer);
  const secondaryTrend = calculateCQSSecondaryTrend(currentBar.close, levels, previousState?.levels);
  return {
    levels,
    prices: { high: currentBar.high, low: currentBar.low, close: currentBar.close },
    primaryPointer,
    secondaryTrend,
    subtrend: classifyCQSSubtrend(primaryPointer, secondaryTrend),
    location: classifyCQSLocation(currentBar.close, levels),
    flow: calculateCQSFlow(currentBar.close, levels, primaryPointer, previousState),
  };
}
