/** OHLC subset needed for floor-pivot calculations. */
export interface PivotSource {
  readonly high: number;
  readonly low: number;
  readonly close: number;
}

/** Full-precision floor-pivot levels derived from one completed candle. */
export interface PivotLevels {
  readonly pivot: number;
  readonly resistance1: number;
  readonly support1: number;
  readonly resistance2: number;
  readonly support2: number;
  readonly range: number;
}

/** Reject missing or inconsistent price history rather than inventing levels. */
export function validatePivotSource(source: PivotSource): void {
  const { high, low, close } = source;
  if (![high, low, close].every(Number.isFinite) || low > high || close < low || close > high) {
    throw new Error('Pivot source must contain finite prices with low <= close <= high');
  }
}

/**
 * Calculate floor pivots without intermediate rounding. CQS's C + H - P and
 * C + L - P are algebraically equivalent to 2P - L and 2P - H.
 */
export function calculatePivotLevels(source: PivotSource): PivotLevels {
  validatePivotSource(source);
  const pivot = (source.high + source.low + source.close) / 3;
  const range = source.high - source.low;
  return {
    pivot,
    resistance1: 2 * pivot - source.low,
    support1: 2 * pivot - source.high,
    resistance2: pivot + range,
    support2: pivot - range,
    range,
  };
}
