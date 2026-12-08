import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBacktestPositions } from '../src/utils/backtestPositions.ts';

test('long and short multi-exit positions aggregate quantity, fees and weighted price once', () => {
  for (const short of [false, true]) {
    const trades = [
      { type: 'entry', tradedValue: 100, date: '2026-10-01T04:00Z', short, shares: 3, commission: 1.3, positionId: 'one' },
      { type: 'exit', tradedValue: 110, date: '2026-10-01T04:10Z', shares: 1, commission: 1.1, positionId: 'one' },
      { type: 'exit', tradedValue: 120, date: '2026-10-01T04:20Z', shares: 2, commission: 1.2, positionId: 'one' },
    ];
    const positions = buildBacktestPositions(trades, 1000);
    assert.equal(positions.length, 1);
    const position = positions[0];
    assert.ok(Math.abs(position.profitLoss - (50 * (short ? -1 : 1) - 3.6)) < 1e-9);
    assert.equal(position.exitLegs.length, 2);
    assert.equal(position.finalExitPrice, 120);
    assert.equal(position.exitPrice, 350 / 3);
    assert.equal(position.cumulativeValue, 1000 + position.profitLoss);
    assert.equal(buildBacktestPositions(trades.slice(0, 2)).length, 0, 'Residual exposure is not a closed position');
    assert.throws(() => buildBacktestPositions([...trades, { ...trades[0], positionId: 'two' },
      { ...trades[1], shares: 4, positionId: 'two' }]), /Invalid exit quantity/);
  }
});

test('legacy full exits and several consecutive positions retain per-position accounting', () => {
  const positions = buildBacktestPositions([
    { type: 'entry', tradedValue: 100, date: '2026-10-01T04:00Z', shares: 2, commission: 1 },
    { type: 'exit', tradedValue: 110, date: '2026-10-01T04:10Z', shares: 2, commission: 1 },
    { type: 'entry', tradedValue: 100, date: '2026-10-01T05:00Z', shares: 1, short: true, commission: 1 },
    { type: 'exit', tradedValue: 95, date: '2026-10-01T05:10Z', shares: .5, commission: 1 },
    { type: 'exit', tradedValue: 90, date: '2026-10-01T05:20Z', shares: .5, commission: 1 },
  ], 1000);
  assert.deepEqual(positions.map(position => position.profitLoss), [18, 4.5]);
  assert.deepEqual(positions.map(position => position.cumulativeValue), [1018, 1022.5]);
});
