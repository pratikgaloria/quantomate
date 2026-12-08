import assert from 'node:assert/strict';
import { BarSeries, ReplayDecision, runReplay } from '@quantomate/core';
import { prepareCQSData } from '@quantomate/data';
import { CQSPositionData, CQSStrategy, findCQSEntry } from '@quantomate/library';
import { CQSDataSet } from './marketData';
import { runCQSBacktest } from './runCQSBacktest';
import { summarizeReplayTrades } from '../research/replayTradeAnalysis';
import { verifyCQSRangeOverlap } from './verifyRangeOverlap';

type CQSResult = ReturnType<typeof runCQSBacktest>;
const closeEnough = (actual: number, expected: number, label: string) =>
  assert.ok(Math.abs(actual - expected) < 1e-7, `${label}: ${actual} versus ${expected}`);
const istDate = (timestamp: number) => new Date(timestamp + 330 * 60_000).toISOString().slice(0, 10);

/** Offline verification of a frozen CQS result, with independent source-fill/accounting checks. */
export function auditCQSBacktest(data: CQSDataSet, result: CQSResult) {
  const replay = result.research.replay;
  assert.equal(replay.status, 'complete');
  const prepared = prepareCQSData(data);
  const strategy = new CQSStrategy(time => prepared.snapshotAt(time), result.research.parameters);
  const decisions = new Map<number, ReplayDecision<CQSPositionData>>();
  const skippedGeometry: Record<string, Record<string, number>> = {};
  const skippedExamples: Record<string, unknown> = {};
  let managementDecisions = 0, target1Transitions = 0;
  const rerun = runReplay<CQSPositionData>(new BarSeries([...data.minuteBars]), {
    name: strategy.name,
    evaluate(context) {
      const decision = strategy.evaluate(context);
      decisions.set(context.asOf, decision);
      if (decision.action === 'manage') {
        managementDecisions++;
        assert.ok(context.position?.protectiveStop !== undefined);
        const previous = context.position!;
        assert.ok(previous.direction === 'long' ? decision.protectiveStop >= previous.protectiveStop!
          : decision.protectiveStop <= previous.protectiveStop!, 'Trails must never loosen');
        if (!previous.data.target1Reached && decision.data.target1Reached) target1Transitions++;
      }
      if (decision.action === 'idle' && decision.reason?.startsWith('invalid-risk-geometry:')) {
        const snapshot = prepared.snapshotAt(context.asOf)!;
        const candidate = findCQSEntry(snapshot, strategy.parameters)!;
        const isLong = candidate.direction === 'long';
        const stop = isLong ? Math.max(candidate.initialStop, candidate.trailingStop)
          : Math.min(candidate.initialStop, candidate.trailingStop);
        const failures = skippedGeometry[candidate.setup] ?? {};
        const count = (key: string) => { failures[key] = (failures[key] ?? 0) + 1; };
        count('decisions');
        if (isLong ? stop >= snapshot.price : stop <= snapshot.price) count('stopOnWrongSide');
        if (isLong ? snapshot.price >= candidate.target1 : snapshot.price <= candidate.target1) count('target1OnWrongSide');
        if (isLong ? candidate.target1 > candidate.target2 : candidate.target1 < candidate.target2) count('targetsOutOfOrder');
        skippedGeometry[candidate.setup] = failures;
        skippedExamples[candidate.setup] ??= { timeIST: new Date(context.asOf + 330 * 60_000).toISOString().replace('Z', '+05:30'),
          price: snapshot.price, stop, target1: candidate.target1, target2: candidate.target2 };
      }
      return decision;
    },
  }, replay.settings);
  // Saved JSON omits optional undefined fields such as openPosition.
  assert.deepEqual(JSON.parse(JSON.stringify(rerun)), JSON.parse(JSON.stringify(replay)),
    'Frozen replay must reproduce exactly with a decision observer');
  const bars = new Map(data.minuteBars.map(bar => [bar.timestamp, bar]));
  const sessionOHLC = new Map<string, { open: number; high: number; low: number; close: number }>();
  for (const bar of data.minuteBars) {
    const date = istDate(bar.timestamp), previous = sessionOHLC.get(date);
    sessionOHLC.set(date, previous ? { open: previous.open, high: Math.max(previous.high, bar.high),
      low: Math.min(previous.low, bar.low), close: bar.close } : { ...bar });
  }
  const dailyPriceDifferences = data.dailyHistory.flatMap(day => {
    const reconstructed = sessionOHLC.get(day.sessionDate);
    if (!reconstructed) return [];
    return [{ sessionDate: day.sessionDate, ...Object.fromEntries((['open', 'high', 'low', 'close'] as const)
      .map(field => [field, Math.abs(day.bar[field] - reconstructed[field])])) }];
  });
  const positions = new Map(replay.positions.map(item => [item.position.id, item]));
  const queued = new Map(replay.orders.filter(order => order.status === 'queued').map(order => [order.orderId, order]));
  const sessions = new Map(prepared.sessions.map(session => [session.sessionId, session]));
  const settings = replay.settings;
  let freshEntriesChecked = 0;
  for (const fill of replay.fills) {
    const bar = bars.get(fill.timestamp);
    assert.ok(bar, `Missing source for ${fill.orderId}`);
    const closed = positions.get(fill.positionId)!;
    const buy = fill.action === 'entry' ? fill.direction === 'long' : fill.direction === 'short';
    let reference = bar!.open;
    if (fill.timing === 'intrabar') {
      assert.equal(fill.reason, 'protective-stop');
      reference = closed.position.protectiveStop!;
      assert.ok(reference >= bar!.low && reference <= bar!.high, 'Stop must cross the source range');
      assert.ok(fill.direction === 'long' ? bar!.open > reference : bar!.open < reference,
        'Gap-through stops must use opening fills');
    } else if (fill.reason === 'protective-stop') {
      assert.ok(fill.direction === 'long' ? bar!.open <= closed.position.protectiveStop!
        : bar!.open >= closed.position.protectiveStop!, 'Opening stop must be breached');
    }
    closeEnough(fill.price, reference * (1 + (buy ? 1 : -1) * settings.slippageRate), 'Adverse fill');
    closeEnough(fill.slippage, Math.abs(fill.price - reference) * fill.quantity, 'Slippage');
    closeEnough(fill.commission, settings.commissionPerOrder + settings.commissionPerUnit * fill.quantity, 'Commission');
    assert.ok(fill.quantity > 0 && fill.quantity <= settings.quantity);
    if (fill.action === 'entry') assert.equal(fill.quantity, settings.quantity);
    const session = sessions.get(istDate(fill.timestamp))!;
    assert.ok(session, 'Every fill must belong to an evaluated session');
    if (fill.action === 'entry') {
      assert.equal(fill.timing, 'open');
      assert.equal(queued.get(fill.orderId)?.timestamp, fill.timestamp, 'Entry follows a completed source candle');
      const decision = decisions.get(fill.timestamp)!;
      assert.equal(decision.action, 'entry');
      if (decision.action !== 'entry') throw new Error('Missing entry decision');
      assert.equal(decision.reason, closed.position.data.setup);
      assert.ok(fill.price > decision.entryPriceBounds!.minimumExclusive
        && fill.price < decision.entryPriceBounds!.maximumExclusive);
      assert.ok(fill.timestamp >= session.entryStartTime && fill.timestamp < session.entryCutoffTime);
      if (strategy.parameters.entryTrigger === 'setup-edge') {
        const snapshot = prepared.snapshotAt(fill.timestamp)!;
        const previousTime = snapshot.session.twoMinute.find(window => window.endTime === fill.timestamp)!.startTime;
        if (previousTime >= session.entryStartTime) {
          const previous = prepared.snapshotAt(previousTime)!;
          const candidate = findCQSEntry(previous, { ...strategy.parameters, enabledSetups: [closed.position.data.setup] });
          if (candidate) {
            const long = candidate.direction === 'long';
            const stop = long ? Math.max(candidate.initialStop, candidate.trailingStop) : Math.min(candidate.initialStop, candidate.trailingStop);
            const valid = [stop, candidate.target1, candidate.target2].every(value => Number.isFinite(value) && value > 0)
              && (long ? stop < previous.price && previous.price < candidate.target1 && candidate.target1 <= candidate.target2
                : stop > previous.price && previous.price > candidate.target1 && candidate.target1 >= candidate.target2);
            assert.equal(valid, false, 'Actual edge entry must follow a nonqualifying same-setup decision');
          }
        }
        freshEntriesChecked++;
      }
    } else if (fill.reason === 'session-square-off') assert.equal(fill.timestamp, session.squareOffTime);
    else if (fill.reason !== 'protective-stop') {
      assert.equal(queued.get(fill.orderId)?.timestamp, fill.timestamp, 'Market exit requires a prior close decision');
      const decision = decisions.get(fill.timestamp)!;
      assert.ok(decision.action === 'exit' || decision.action === 'manage');
      if (fill.reason === 'target-1-partial') {
        assert.equal(decision.action, 'manage');
        if (decision.action === 'manage') assert.equal(fill.quantity, decision.reduce?.quantity);
      }
    }
  }
  let previousExit = 0;
  for (const closed of replay.positions) {
    const position = closed.position;
    assert.ok(position.entryTime >= previousExit, 'Positions cannot overlap');
    assert.equal(istDate(position.entryTime), istDate(closed.exitTime), 'No overnight exposure');
    const fills = replay.fills.filter(fill => fill.positionId === position.id);
    assert.ok(fills.length >= 2);
    assert.equal(fills[0].action, 'entry'); assert.equal(fills[1].action, 'exit');
    const exits = fills.slice(1);
    assert.ok(exits.every(fill => fill.action === 'exit'));
    closeEnough(exits.reduce((sum, fill) => sum + fill.quantity, 0), position.quantity, 'Exited quantity');
    closeEnough(closed.exitPrice, exits.at(-1)!.price, 'Final exit price');
    const gross = exits.reduce((sum, fill) => sum + (fill.price - position.entryPrice) * fill.quantity
      * (position.direction === 'long' ? 1 : -1), 0);
    const commission = fills.reduce((sum, fill) => sum + fill.commission, 0);
    closeEnough(closed.grossProfit, gross, 'Position P&L');
    closeEnough(closed.commission, commission, 'Position fees');
    closeEnough(closed.netProfit, gross - commission, 'Net P&L');
    previousExit = closed.exitTime;
  }
  closeEnough(replay.positions.reduce((sum, item) => sum + item.netProfit, 0), result.report.returns, 'Report P&L');
  closeEnough(replay.finalEquity, replay.initialCapital + result.report.returns, 'Final equity');
  // Rebuild at five complete-session prefixes; later sessions and macro candles are absent.
  const dates = prepared.sessions.map(session => session.sessionId);
  const prefixDates = [...new Set([0, .25, .5, .75, 1].map(fraction => dates[Math.floor((dates.length - 1) * fraction)]))];
  let prefixSnapshotsChecked = 0;
  for (const date of prefixDates) {
    const cutoff = sessions.get(date)!.closeTime;
    const prefix = prepareCQSData({ ...data, endDate: date, tradingDates: data.tradingDates.filter(day => day <= date),
      dailyCalendar: data.dailyCalendar ? { ...data.dailyCalendar, endDate: date,
        tradingDates: data.dailyCalendar.tradingDates.filter(day => day <= date) } : undefined,
      minuteBars: data.minuteBars.filter(bar => bar.timestamp < cutoff),
      dailyHistory: data.dailyHistory.filter(day => day.sessionDate <= date) });
    for (const time of prepared.decisionTimes.filter(time => istDate(time) === date)) {
      assert.deepEqual(prefix.snapshotAt(time), prepared.snapshotAt(time), 'Later sessions cannot affect earlier snapshots');
      prefixSnapshotsChecked++;
    }
  }
  const exampleIds = [...new Set([
    ...['protective-stop', 'synchronized-flip', 'target-2', 'session-square-off']
      .map(reason => replay.positions.find(item => item.exitReason === reason)?.position.id),
    [...replay.positions].sort((a, b) => a.netProfit - b.netProfit)[0]?.position.id,
    [...replay.positions].sort((a, b) => b.netProfit - a.netProfit)[0]?.position.id,
  ].filter((id): id is string => !!id))];
  const representativeTrades = exampleIds.map(id => {
    const closed = positions.get(id)!;
    const entry = decisions.get(closed.position.entryTime)!;
    assert.equal(entry.action, 'entry');
    return { positionId: id, setup: closed.position.data.setup, direction: closed.position.direction,
      entryTimeIST: new Date(closed.position.entryTime + 330 * 60_000).toISOString().replace('Z', '+05:30'),
      entryPrice: closed.position.entryPrice, initialStop: entry.action === 'entry' ? entry.protectiveStop : undefined,
      finalStop: closed.position.protectiveStop, target1: closed.position.data.target1, target2: closed.position.data.target2,
      exitTimeIST: new Date(closed.exitTime + 330 * 60_000).toISOString().replace('Z', '+05:30'),
      exitPrice: closed.exitPrice, exitReason: closed.exitReason, netProfit: closed.netProfit };
  });
  return {
    variant: result.research.variant, coverage: result.research.coverage, parameters: result.research.parameters,
    verification: { exactReplay: true, sourceFillsChecked: replay.fills.length, positionsReconciled: replay.positions.length,
      managementDecisions, target1Transitions, prefixDates, prefixSnapshotsChecked, freshEntriesChecked },
    analysis: summarizeReplayTrades(replay, item => item.setup, istDate), skippedGeometry, skippedExamples, representativeTrades,
    dailyPriceDifferences,
    rangeOverlap: verifyCQSRangeOverlap(data, result.research.parameters),
    suppressedEntriesBySetup: replay.diagnostics.filter(item => item.message.startsWith('entry-trigger-not-fresh:'))
      .reduce<Record<string, number>>((counts, item) => {
        const setup = item.message.split(':')[1]; counts[setup] = (counts[setup] ?? 0) + 1; return counts;
      }, {}),
    cancelledOrders: replay.orders.filter(order => order.status === 'cancelled').reduce<Record<string, number>>((counts, order) => {
      counts[order.reason] = (counts[order.reason] ?? 0) + 1; return counts;
    }, {}),
  };
}
