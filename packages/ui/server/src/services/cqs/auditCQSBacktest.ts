import assert from 'node:assert/strict';
import { CQS_AFL_VARIANT } from '@quantomate/library';
import { CQSDataSet } from './marketData';
import { runCQSBacktest } from './runCQSBacktest';
import { summarizeReplayTrades } from '../research/replayTradeAnalysis';

type CQSResult = ReturnType<typeof runCQSBacktest>;
const istDate = (timestamp: number) => new Date(timestamp + 330 * 60_000).toISOString().slice(0, 10);

export function auditCQSBacktest(data: CQSDataSet, result: CQSResult) {
  assert.equal(result.research.variant, CQS_AFL_VARIANT, 'The audit requires a CQS AFL Presets result');
  const replay = result.research.replay;
  assert.equal(replay.status, 'complete');
  const { initialCapital, quantity, slippageRate, commissionPerOrder, commissionPerUnit } = replay.settings;
  const rerun = runCQSBacktest(data, { capital: initialCapital, quantity, slippageRate, commissionPerOrder, commissionPerUnit },
    result.research.parameters);
  assert.deepEqual(JSON.parse(JSON.stringify(rerun.research.replay)), JSON.parse(JSON.stringify(replay)),
    'Frozen replay must match regenerated events and accounting');

  const source = new Map(data.minuteBars.map(bar => [bar.timestamp, bar]));
  for (const fill of replay.fills) {
    const bar = source.get(fill.timestamp);
    assert.ok(bar && fill.timing === 'open', 'Every fill requires a corresponding source open');
    const buy = (fill.direction === 'long') === (fill.action === 'entry');
    const expected = bar.open * (1 + (buy ? 1 : -1) * slippageRate);
    assert.ok(Math.abs(fill.price - expected) < 1e-7, 'Fill must reconcile to source open and slippage');
  }
  return {
    variant: result.research.variant,
    coverage: result.research.coverage,
    verification: { exactReplay: true, sourceFillsChecked: replay.fills.length },
    analysis: summarizeReplayTrades(replay, item => String(item.setup), istDate),
  };
}
