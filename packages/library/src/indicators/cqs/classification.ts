import { CQSPointer, CQSSecondaryTrend, CQSSubtrend } from './types';

const SUBTREND_CODES: Record<CQSPointer, Record<CQSSecondaryTrend, CQSSubtrend>> = {
  1: { 1: 'P DUDU', 0: 'P DUCA', [-1]: 'P DUDD' },
  [-1]: { 1: 'P DDDU', 0: 'P DDCA', [-1]: 'P DDDD' },
};

/** Combine primary direction and secondary trend without changing either. */
export function classifyCQSSubtrend(pointer: CQSPointer, trend: CQSSecondaryTrend): CQSSubtrend {
  return SUBTREND_CODES[pointer][trend];
}
