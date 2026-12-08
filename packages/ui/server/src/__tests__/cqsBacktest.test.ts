import assert from 'node:assert/strict';
import { prepareCQSData } from '@quantomate/data';
import { runCQSBacktest } from '../services/cqs/runCQSBacktest';
import { createCQSResearchFixture } from './fixtures/cqsFixture';
import { auditCQSBacktest } from '../services/cqs/auditCQSBacktest';
import { calculatePivotLevels } from '@quantomate/library';

const data = createCQSResearchFixture();
const settings = { capital: 100_000, quantity: 1, slippageRate: 0.0001, commissionPerOrder: 1, commissionPerUnit: 0 };
const prepared = prepareCQSData(data);
const timestamp = prepared.decisionTimes[0];
const before = prepared.snapshotAt(timestamp)!;
assert.equal(before.timestamp, timestamp);
assert.equal(before.openingPrice, 10_020);
assert.ok(before.tenMinute.completed.every(bar => bar.endTime <= timestamp));
const futureChanged = { ...data, minuteBars: data.minuteBars.map(bar => bar.timestamp > timestamp + 60 * 60_000
  ? { ...bar, high: bar.high + 500 } : bar) };
assert.deepEqual(prepareCQSData(futureChanged).snapshotAt(timestamp), before, 'Future intraday prices cannot change an earlier snapshot');
const result = runCQSBacktest(data, settings);
assert.equal(result.research.replay.status, 'complete');
assert.ok(result.report.numberOfTrades > 0, 'The fixture must exercise actual setup/fill/exit behavior');
assert.equal(result.report.trades.length, result.report.numberOfTrades * 2);
assert.ok(Math.abs(result.research.replay.positions.reduce((sum, trade) => sum + trade.netProfit, 0) - result.report.returns) < 1e-8);
assert.equal(result.chartData.equity.at(-1)!.value, result.report.finalCapital);
assert.equal(result.report.totalCommissions, result.report.trades.length);
assert.equal(result.research.coverage.minuteBars, 375);
assert.ok(result.report.trades.every(trade => trade.date.getTime() < prepared.sessions[0].closeTime));
assert.deepEqual(runCQSBacktest(data, settings), result, 'Repeated calls must be deterministic');
const audit = auditCQSBacktest(data, JSON.parse(JSON.stringify(result)));
assert.equal(audit.verification.sourceFillsChecked, result.report.trades.length);
assert.equal(audit.analysis.overall.trades, result.report.numberOfTrades);
assert.ok(Math.abs(audit.analysis.overall.netProfit - result.report.returns) < 1e-8);
assert.ok(audit.verification.prefixSnapshotsChecked > 0);
const corrupted = structuredClone(result);
corrupted.research.replay = { ...corrupted.research.replay,
  fills: corrupted.research.replay.fills.map((fill, index) => index === 0 ? { ...fill, price: fill.price + 1 } : fill) };
assert.throws(() => auditCQSBacktest(data, corrupted), /Frozen replay/);
const providerHistory = [...data.dailyHistory, ...data.tradingDates.map(sessionDate => ({ sessionDate,
  bar: { timestamp: Date.parse(sessionDate), open: 10_000, high: 10_200, low: 9800, close: 10_080, volume: 0 } }))];
const providerData = { ...data, macroPolicy: { basis: 'provider-daily' as const, seedDate: '2026-08-03' },
  dailyHistory: providerHistory, dailyCalendar: { startDate: '2026-08-03', endDate: data.endDate,
    tradingDates: providerHistory.map(day => day.sessionDate) } };
const providerPrepared = prepareCQSData(providerData);
assert.deepEqual(providerPrepared.snapshotAt(timestamp)!.daily.levels, calculatePivotLevels(providerHistory.at(-2)!.bar),
  'D levels must use the settled provider candle, not the reconstructed minute close');
const providerResult = runCQSBacktest(providerData, settings);
assert.equal(providerResult.research.variant, 'cqs-v2-no-partials-provider-daily');
assert.equal(providerResult.research.macroPolicy.basis, 'provider-daily');
const finalDayChanged = { ...providerData, dailyHistory: providerHistory.map(day => day.sessionDate === data.endDate
  ? { ...day, bar: { ...day.bar, high: day.bar.high + 5000, close: day.bar.close + 4000 } } : day) };
assert.deepEqual(runCQSBacktest(finalDayChanged, settings).research.replay, providerResult.research.replay,
  'Final-session official daily values cannot affect that same session');
assert.equal(auditCQSBacktest(providerData, JSON.parse(JSON.stringify(providerResult))).verification.exactReplay, true);
const partialResult = runCQSBacktest(providerData, settings, { target1Booking: 'half', quantityStep: .5 });
assert.equal(partialResult.research.variant, 'cqs-v3-half-t1-provider-daily');
assert.ok(partialResult.report.partialExitFills > 0, 'Partial fixture must book actual T1 quantity');
assert.equal(partialResult.report.trades.length, partialResult.report.numberOfTrades * 2 + partialResult.report.partialExitFills);
assert.equal(partialResult.report.totalCommissions, partialResult.report.trades.length);
assert.equal(auditCQSBacktest(providerData, JSON.parse(JSON.stringify(partialResult))).verification.exactReplay, true);
// A minute-range stop during the opening drive leaves the valid entry condition persistent.
const triggerFixture = { ...providerData, minuteBars: providerData.minuteBars.map(bar =>
  bar.timestamp === Date.parse('2026-10-30T09:23:00+05:30') ? { ...bar, low: bar.open - 25 } : bar) };
for (const target1Booking of ['none', 'half'] as const) {
  const edge = runCQSBacktest(triggerFixture, settings, { entryTrigger: 'setup-edge', target1Booking, quantityStep: .5 });
  assert.equal(edge.research.variant, target1Booking === 'none'
    ? 'cqs-v4-no-partials-setup-edge-provider-daily' : 'cqs-v5-half-t1-setup-edge-provider-daily');
  assert.equal(edge.research.entryTriggerPolicy, 'setup-edge');
  assert.equal(edge.research.suppressedEntryDecisions, edge.research.replay.diagnostics
    .filter(item => item.message.startsWith('entry-trigger-not-fresh:')).length);
  assert.ok(edge.research.suppressedEntryDecisions > 0, 'Fixture must exercise the new entry gate');
  assert.equal(auditCQSBacktest(triggerFixture, JSON.parse(JSON.stringify(edge))).verification.exactReplay, true);
  assert.deepEqual(runCQSBacktest({ ...finalDayChanged, minuteBars: triggerFixture.minuteBars }, settings,
    { entryTrigger: 'setup-edge', target1Booking, quantityStep: .5 })
    .research.replay, edge.research.replay, 'Future settled daily changes cannot alter edge entries');
}
assert.throws(() => runCQSBacktest(data, settings, { entryTrigger: 'setup-edge' }), /provider-daily/);
assert.throws(() => runCQSBacktest(providerData, settings, { target1Booking: 'half', quantityStep: 1 }), /at least two/);
assert.throws(() => runCQSBacktest(data, settings, { target1Booking: 'half', quantityStep: .5 }), /provider-daily/);
assert.throws(() => runCQSBacktest(data, { ...settings, slippageRate: 0 }), /nonzero/);
assert.throws(() => runCQSBacktest({ ...data, minuteBars: data.minuteBars.filter((_, index) => index !== 400) }, settings), /Incomplete CQS source/);
console.log(`CQS feature replay passed: ${result.report.numberOfTrades} closed synthetic positions; net P&L reconciles to ${result.report.returns.toFixed(4)}`);
