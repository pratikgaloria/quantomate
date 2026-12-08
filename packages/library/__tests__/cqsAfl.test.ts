import { calculateCQSAflCycle } from '../src/indicators/cqs';
import { evaluateCQSAflPresetGates, evaluateCQSAflSetups } from '../src/strategies/cqs';

describe('CQS AFL calculations', () => {
  test('applies the individual preset conditions and rejects missing required fields', () => {
    expect(evaluateCQSAflPresetGates({
      weekly: { subtrend: 'P DUCA', location: 1 },
      daily: { location: 1, flow: 1 },
      hourly: { subtrend: 'P DUCA', location: 3, flow: 1 },
    })).toEqual({ 1: true, 2: true, 3: true, 4: true, [-1]: false, [-2]: true, [-3]: false, [-4]: false });
    expect(evaluateCQSAflPresetGates({
      weekly: { subtrend: 'P DDDD' },
      daily: { subtrend: 'P DDCA', location: 3 },
      hourly: { subtrend: 'P DUDU' },
    })).toEqual({ 1: false, 2: false, 3: false, 4: false, [-1]: false, [-2]: false, [-3]: true, [-4]: true });
  });

  test('publishes cycle values for the following period and preserves prefixes', () => {
    const candles = [10, 9, 10, 12, 14, 16, 18].map(close => ({ high: close + 1, low: close - 1, close }));
    const states = calculateCQSAflCycle(candles);

    expect(states[2].bands).toBeUndefined();
    expect(states[3]).toMatchObject({ pointer: -1, bands: { pivot: 29 / 3 } });
    expect(states[4]).toMatchObject({ pointer: 1, reversal: 0 });
    expect(states[5].reversal).toBe(1);
    expect(states[6].reversal).toBe(0);
    expect(states[5].trend).toBeUndefined();
    expect(states[6].trend).toBe(1);

    for (let length = 0; length < candles.length; length++) {
      expect(calculateCQSAflCycle(candles.slice(0, length))).toEqual(states.slice(0, length + 1));
    }
  });

  test('keeps boundary location missing and uses movement between adjacent locations for flow', () => {
    const candles = [10, 11, 9, 10, 8, 12].map(close => ({ high: close, low: close, close }));
    const states = calculateCQSAflCycle(candles);

    expect(states[3].location).toBe(1);
    expect(states[4].location).toBeUndefined();
    expect(states[5].flow).toBeUndefined();
    expect(states[6]).toMatchObject({ location: 4, flow: 1 });
  });

  test('uses the third probe bar and keeps breakouts independent of pointer', () => {
    const input = {
      close: 121, pointer: -1 as const,
      daily: { support1: 90, resistance1: 120 },
      hourly: { support1: 100, resistance1: 125 },
      twoMinute: { support1: 121, resistance1: 123 },
      probeBars: [{ low: 113, high: 118 }, { low: 111, high: 119 }, { low: 105, high: 120 }],
      zoneTolerance: 20,
    };

    expect(evaluateCQSAflSetups(input)).toMatchObject({ 1: false, 2: true, 3: false, 4: false, [-3]: true });
    expect(evaluateCQSAflSetups({ ...input, pointer: 1 })).toMatchObject({ 1: true, 3: true });
    expect(evaluateCQSAflSetups({ ...input, twoMinute: { ...input.twoMinute, support1: 120 } })[2]).toBe(false);
  });
});
