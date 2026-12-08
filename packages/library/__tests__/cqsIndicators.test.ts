import { Bar, BarSeries } from '@quantomate/core';
import {
  calculatePivotLevels, calculateCQSState, calculateCQSFlow,
  CQSStateIndicator, classifyCQSLocation, classifyCQSSubtrend,
  CQSSecondaryTrend, CQSPointer, CQSSubtrend,
} from '../src/indicators';

const seed = { high: 120, low: 90, close: 111 };
const priceBar = (close: number) => ({ high: 150, low: 80, close });
const bars: Bar[] = [
  seed,
  { high: 130, low: 100, close: 126 },
  { high: 128, low: 110, close: 120 },
  { high: 119, low: 105, close: 108 },
].map((prices, index) => ({ ...prices, open: prices.close, volume: 1, timestamp: index * 60_000 }));

describe('CQS confirmed-state feature', () => {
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

  test('keeps equality, bootstrap and persistent pointer semantics distinct from secondary trend', () => {
    const bearish = calculateCQSState(seed, priceBar(100));
    const bullish = calculateCQSState(seed, priceBar(110));
    expect(bearish).toMatchObject({ primaryPointer: -1, secondaryTrend: 0, flow: -1, subtrend: 'P DDCA' });
    expect(bullish).toMatchObject({ primaryPointer: 1, secondaryTrend: 0, flow: 1, subtrend: 'P DUCA' });
    expect(calculateCQSState(seed, priceBar(124), bearish)).toMatchObject({ primaryPointer: -1, secondaryTrend: 0, location: 4 });
    expect(calculateCQSState(seed, priceBar(94), bullish)).toMatchObject({ primaryPointer: 1, secondaryTrend: 0, location: 2 });
    expect(calculateCQSState(seed, priceBar(107))).toMatchObject({ primaryPointer: 1, location: 3 });
    expect([124, 107, 94, 93].map(price => classifyCQSLocation(price, bullish.levels))).toEqual([4, 3, 2, 1]);
    const expected: CQSSubtrend[] = ['P DUDD', 'P DUCA', 'P DUDU', 'P DDDD', 'P DDCA', 'P DDDU'];
    const combinations: CQSSubtrend[] = [];
    for (const pointer of [1, -1] as CQSPointer[]) {
      for (const trend of [-1, 0, 1] as CQSSecondaryTrend[]) combinations.push(classifyCQSSubtrend(pointer, trend));
    }
    expect(combinations).toEqual(expected);
  });

  test('updates trend and symmetric flow from breakouts, moving bands and prior state', () => {
    const states = new CQSStateIndicator().calculate(new BarSeries(bars));
    expect(states.toArray().map(state => state && [state.primaryPointer, state.secondaryTrend, state.flow]))
      .toEqual([undefined, [1, 1, 1], [1, 1, 1], [-1, -1, -1]]);
    const previous = calculateCQSState(seed, priceBar(100));
    const levels = previous.levels;
    expect(calculateCQSFlow(106, { ...levels, resistance1: 123 }, -1, previous)).toBe(-1);
    expect(calculateCQSFlow(108, { ...levels, support1: 95 }, 1, previous)).toBe(1);
    // Contracting band: when both prose conditions qualify, rising support wins.
    expect(calculateCQSFlow(107, { ...levels, support1: 95, resistance1: 123 }, -1, previous)).toBe(1);
    expect(calculateCQSFlow(100, levels, -1, previous)).toBe(previous.flow);
  });

  test('batch and sequential replay agree, preserve warmup and never rewrite the past', () => {
    const indicator = new CQSStateIndicator();
    expect(indicator.calculate(new BarSeries()).length).toBe(0);
    expect(indicator.calculate(new BarSeries(bars.slice(0, 1))).toArray()).toEqual([undefined]);
    const original = JSON.stringify(bars);
    const allStates = indicator.calculate(new BarSeries(bars)).toArray();
    for (let length = 1; length <= bars.length; length++) {
      expect(indicator.calculate(new BarSeries(bars.slice(0, length))).toArray()).toEqual(allStates.slice(0, length));
    }
    const prior = calculateCQSState(bars[0], bars[1]);
    const serializedPrior = JSON.stringify(prior);
    expect(calculateCQSState(bars[1], bars[2], prior)).toEqual(allStates[2]);
    expect(calculateCQSState(bars[1], bars[2], prior)).toEqual(allStates[2]);
    expect(JSON.stringify(prior)).toBe(serializedPrior);
    expect(JSON.stringify(bars)).toBe(original);
  });
});
