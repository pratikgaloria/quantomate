import { calculatePivotLevels } from '../src/indicators';

const seed = { high: 120, low: 90, close: 111 };

describe('CQS pivot levels', () => {
  test('derives full-precision pivot levels compatible with existing floor pivots', () => {
    expect(calculatePivotLevels(seed)).toEqual({
      pivot: 107, resistance1: 124, support1: 94, resistance2: 137, support2: 77, range: 30,
    });
    const source = { high: 137, low: 91, close: 119 };
    const levels = calculatePivotLevels(source);
    expect(levels.pivot).toBe(347 / 3);
    expect(levels.resistance1).toBeCloseTo(source.close + source.high - levels.pivot, 12);
    expect(levels.support1).toBeCloseTo(source.close + source.low - levels.pivot, 12);
    expect(levels.resistance1 - levels.support1).toBeCloseTo(source.high - source.low, 12);
    expect(() => calculatePivotLevels({ high: 1, low: 2, close: 1 })).toThrow();
    expect(() => calculatePivotLevels({ ...seed, close: NaN })).toThrow();
  });

});
