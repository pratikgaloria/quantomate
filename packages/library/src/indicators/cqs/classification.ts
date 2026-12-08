import { PivotLevels } from '../pivotLevels';
import { CQSLocation, CQSPointer, CQSSecondaryTrend, CQSSubtrend } from './types';

const SUBTREND_CODES: Record<CQSPointer, Record<CQSSecondaryTrend, CQSSubtrend>> = {
  1: { 1: 'P DUDU', 0: 'P DUCA', [-1]: 'P DUDD' },
  [-1]: { 1: 'P DDDU', 0: 'P DDCA', [-1]: 'P DDDD' },
};

/** Classify price; equality with resistance belongs to the upper zone. */
export function classifyCQSLocation(price: number, levels: PivotLevels): CQSLocation {
  if (price >= levels.resistance1) return 4;
  if (price >= levels.pivot) return 3;
  if (price >= levels.support1) return 2;
  return 1;
}

/** Strict band break flips the pointer; equality carries the previous value. */
export function calculateCQSPointer(price: number, levels: PivotLevels, previous: CQSPointer): CQSPointer {
  if (price > levels.resistance1) return 1;
  if (price < levels.support1) return -1;
  return previous;
}

/** Secondary trend measures breakout or directional band movement. */
export function calculateCQSSecondaryTrend(
  price: number,
  levels: PivotLevels,
  previousLevels?: PivotLevels
): CQSSecondaryTrend {
  if (price > levels.resistance1) return 1;
  if (price < levels.support1) return -1;
  if (previousLevels) {
    const risingBand = levels.resistance1 >= previousLevels.resistance1 && levels.support1 > previousLevels.support1;
    const fallingBand = levels.support1 <= previousLevels.support1 && levels.resistance1 < previousLevels.resistance1;
    if (risingBand && price >= levels.pivot) return 1;
    if (fallingBand && price <= levels.pivot) return -1;
  }
  return 0;
}

/** Combine primary direction and secondary trend without changing either. */
export function classifyCQSSubtrend(pointer: CQSPointer, trend: CQSSecondaryTrend): CQSSubtrend {
  return SUBTREND_CODES[pointer][trend];
}
