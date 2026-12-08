import assert from 'node:assert/strict';
import { prepareCQSData } from '@quantomate/data';
import { runCQSBacktest } from '../services/cqs/runCQSBacktest';
import { createCQSResearchFixture } from './fixtures/cqsFixture';
import { auditCQSBacktest } from '../services/cqs/auditCQSBacktest';
import { calculatePivotLevels } from '@quantomate/library';

const data = createCQSResearchFixture();
const settings = { capital: 100_000, quantity: 1, slippageRate: 0.0001, commissionPerOrder: 1, commissionPerUnit: 0 };
const aflParameters = { strategyVariant: 'afl-presets', aflTradeMode: 'direct' } as const;
const aflPrepared = prepareCQSData(data);
const firstAflDecision = aflPrepared.decisionTimes.find(time => aflPrepared.snapshotAt(time))!;
const firstAflSnapshot = aflPrepared.snapshotAt(firstAflDecision);
assert.ok(firstAflSnapshot);
const changeNextMinute = { ...data, minuteBars: data.minuteBars.map(bar =>
  bar.timestamp === firstAflDecision ? { ...bar, high: bar.high + 500, low: bar.low - 500 } : bar) };
assert.deepEqual(prepareCQSData(changeNextMinute).snapshotAt(firstAflDecision), firstAflSnapshot,
  'The next source minute must not change the active ten-minute probe or any earlier input');
const aflResult = runCQSBacktest(data, settings, aflParameters);
assert.equal(aflResult.research.variant, 'cqs-afl-presets-confirmed');
assert.equal(aflResult.research.executionPolicy, 'next-open-strategy-close-stop');
assert.ok(aflResult.report.numberOfTrades > 0);
assert.ok(aflResult.research.replay.fills.every(fill => fill.timing === 'open'));
assert.equal(aflResult.research.replay.settings.sessions[0].squareOffTime, Date.parse('2026-10-30T15:20:00+05:30'));
assert.equal(runCQSBacktest(data, settings, { ...aflParameters, aflWeeklySubtrends: '1,2,3,4,5,6' })
  .research.aflOptions?.marketFilters.weekly?.subtrends?.length, 6);
assert.throws(() => runCQSBacktest(data, settings, { ...aflParameters, aflGatingMode: 'optimizer', aflDailySubtrends: '1,2' }),
  /one code/);

const audit = auditCQSBacktest(data, JSON.parse(JSON.stringify(aflResult)));
assert.equal(audit.verification.sourceFillsChecked, aflResult.report.trades.length);
assert.equal(audit.analysis.overall.trades, aflResult.report.numberOfTrades);
const corrupted = structuredClone(aflResult);
corrupted.research.replay = { ...corrupted.research.replay,
  fills: corrupted.research.replay.fills.map((fill, index) => index === 0 ? { ...fill, price: fill.price + 1 } : fill) };
assert.throws(() => auditCQSBacktest(data, corrupted), /Frozen replay/);
assert.deepEqual(runCQSBacktest(data, settings, aflParameters), aflResult);
assert.throws(() => runCQSBacktest(data, { ...settings, slippageRate: 0 }), /nonzero/);
assert.throws(() => runCQSBacktest({ ...data, minuteBars: data.minuteBars.filter((_, index) => index !== 400) }, settings),
  /Incomplete CQS source/);
const providerHistory = [...data.dailyHistory, ...data.tradingDates.map(sessionDate => ({ sessionDate,
  bar: { timestamp: Date.parse(sessionDate), open: 10_000, high: 10_200, low: 9800, close: 10_080, volume: 0 } }))];
const providerData = { ...data, macroPolicy: { basis: 'provider-daily' as const, seedDate: '2026-08-03' },
  dailyHistory: providerHistory, dailyCalendar: { startDate: '2026-08-03', endDate: data.endDate,
    tradingDates: providerHistory.map(day => day.sessionDate) } };
const providerLevels = calculatePivotLevels(providerHistory.at(-2)!.bar);
const providerSnapshot = prepareCQSData(providerData).snapshotAt(firstAflDecision)!;
assert.equal(providerSnapshot.daily.resistance1, providerLevels.resistance1);
assert.equal(providerSnapshot.daily.support1, providerLevels.support1);
console.log(`CQS AFL feature replay passed: ${aflResult.report.numberOfTrades} closed synthetic positions`);
