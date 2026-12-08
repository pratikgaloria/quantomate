import { ReplayContext, ReplayPosition } from '@quantomate/core';
import {
  CQSStrategy, CQSSnapshot, CQSSetup, CQSState, CQSPositionData, createCQSSessionSchedule,
  PivotLevels, PivotSource,
  evaluateCQSEntry,
} from '../src';

const session = createCQSSessionSchedule('2026-10-30');
const levels = (pivot: number, resistance1: number, support1: number): PivotLevels => ({
  pivot, resistance1, support1, resistance2: pivot + resistance1 - support1,
  support2: pivot - resistance1 + support1, range: resistance1 - support1,
});
const state = (pointer: 1 | -1, bands: PivotLevels, prices: PivotSource): CQSState => ({
  levels: bands, prices, primaryPointer: pointer, secondaryTrend: pointer,
  flow: pointer, subtrend: pointer === 1 ? 'P DUDU' : 'P DDDD', location: 3,
});
function snapshotFor(setup: CQSSetup): CQSSnapshot {
  const hour = levels(105, 110, 100), day = levels(120, 130, 110);
  const ten = levels(106, 111, 101), two = levels(109, 111, 107);
  const prices = { high: 113, low: 109, close: 112 };
  const snapshot: CQSSnapshot = {
    timestamp: session.tenMinute[1].endTime, price: 112, session, openingPrice: 112, openingHourlyLevels: hour,
    weekly: { levels: day, confirmed: state(1, day, prices) }, daily: { levels: day, confirmed: state(1, day, prices) },
    hourly: { levels: hour, confirmed: state(1, hour, prices), observed: prices },
    tenMinute: { levels: ten, confirmed: state(1, ten, prices), completed: [{ ...prices,
      startTime: session.tenMinute[1].startTime, endTime: session.tenMinute[1].endTime, sessionId: session.sessionId }] },
    twoMinute: state(1, two, prices),
  };
  if (setup === 'opening-breakdown-short') return { ...snapshot, price: 88, openingPrice: 88,
    daily: { levels: levels(80, 90, 70) },
    tenMinute: { ...snapshot.tenMinute, levels: levels(94, 99, 89), confirmed: state(-1, ten, prices) },
    twoMinute: state(-1, levels(89, 92, 87), { high: 90, low: 86, close: 88 }) };
  if (setup === 'early-spring-long') return { ...snapshot,
    hourly: { ...snapshot.hourly, levels: levels(110, 120, 100) },
    tenMinute: { ...snapshot.tenMinute, levels: levels(110, 115, 105), completed: [
      { high: 105, low: 95, close: 98, startTime: session.openTime, endTime: session.tenMinute[0].endTime, sessionId: session.sessionId },
      snapshot.tenMinute.completed[0],
    ] } };
  if (setup === 'daily-ceiling-short') return { ...snapshot,
    daily: { levels: levels(100, 130, 70) }, hourly: { ...snapshot.hourly, levels: levels(112, 120, 105) },
    tenMinute: { ...snapshot.tenMinute, confirmed: state(-1, ten, prices), completed: [{ ...snapshot.tenMinute.completed[0], high: 125 }] },
    twoMinute: state(-1, levels(112, 117, 107), prices) };
  if (setup === 'daily-floor-long') return { ...snapshot,
    daily: { levels: levels(130, 160, 100) }, hourly: { ...snapshot.hourly, levels: levels(110, 120, 100) },
    tenMinute: { ...snapshot.tenMinute, completed: [{ ...snapshot.tenMinute.completed[0], low: 105 }] } };
  if (setup === 'hourly-breakout-long') return { ...snapshot, daily: { levels: levels(140, 150, 130) } };
  if (setup === 'hourly-rejection-short') return { ...snapshot,
    hourly: { ...snapshot.hourly, levels: levels(112, 120, 105), confirmed: state(-1, hour, prices) },
    daily: { levels: levels(120, 145, 95) },
    tenMinute: { ...snapshot.tenMinute, levels: levels(120, 125, 115), confirmed: state(-1, ten, prices) },
    twoMinute: state(-1, levels(112, 117, 107), prices) };
  return snapshot;
}
const context = (snapshot: CQSSnapshot, position?: ReplayPosition<CQSPositionData>): ReplayContext<CQSPositionData> => ({
  asOf: snapshot.timestamp, market: { length: 0, at: () => undefined }, equity: 100_000, position,
});
const setups: CQSSetup[] = ['opening-drive-long', 'opening-breakdown-short', 'early-spring-long',
  'daily-ceiling-short', 'daily-floor-long', 'hourly-breakout-long', 'hourly-rejection-short'];

describe('CQS setup and position lifecycle', () => {
  test('setup-edge rejects a continuous valid episode, rearms on failure and resets at the first eligible session decision', () => {
    const snapshot = snapshotFor('opening-drive-long');
    const previousTime = snapshot.timestamp - 2 * 60_000;
    const previous = { ...snapshot, timestamp: previousTime };
    const snapshots = new Map([[snapshot.timestamp, snapshot], [previousTime, previous]]);
    const strategy = new CQSStrategy(time => snapshots.get(time), { entryTrigger: 'setup-edge', enabledSetups: ['opening-drive-long'] });
    expect(strategy.evaluate(context(snapshot))).toEqual({ action: 'idle', reason: 'entry-trigger-not-fresh:opening-drive-long' });
    snapshots.set(previousTime, { ...previous, price: 109 });
    expect(strategy.evaluate(context(snapshot))).toMatchObject({ action: 'entry', reason: 'opening-drive-long' });
    snapshots.set(previousTime, { ...previous, daily: { levels: levels(110, 111, 109) } });
    expect(strategy.evaluate(context(snapshot))).toMatchObject({ action: 'entry' }); // Invalid target geometry broke the episode.
    const first = { ...snapshot, timestamp: session.entryStartTime, tenMinute: { ...snapshot.tenMinute, completed: [] } };
    expect(new CQSStrategy(time => time === first.timestamp ? first : undefined, { entryTrigger: 'setup-edge' })
      .evaluate(context(first))).toMatchObject({ action: 'entry' });
    expect(() => new CQSStrategy(time => time === snapshot.timestamp ? snapshot : undefined, { entryTrigger: 'setup-edge' })
      .evaluate(context(snapshot))).toThrow('preceding eligible');
    expect(strategy.evaluate(context(snapshot))).toEqual(strategy.evaluate(context(snapshot)));
    const position: ReplayPosition<CQSPositionData> = { id: 'held', direction: 'long', quantity: 1, entryPrice: 110,
      entryTime: session.entryStartTime, protectiveStop: 100,
      data: { setup: 'opening-drive-long', target1: 130, target2: 140, target1Reached: false } };
    expect(strategy.evaluate(context(snapshot, position)))
      .toEqual(new CQSStrategy(time => snapshots.get(time)).evaluate(context(snapshot, position)));
  });

  test('a change of priority does not manufacture a fresh signal for an already qualifying setup', () => {
    const base = snapshotFor('opening-drive-long');
    const current = { ...base, daily: { levels: levels(130, 160, 100) }, hourly: { ...base.hourly,
      observed: { high: 113, low: 111, close: 112 } }, tenMinute: { ...base.tenMinute,
      completed: [{ ...base.tenMinute.completed[0], low: 111 }] } };
    const previous = { ...current, timestamp: current.timestamp - 2 * 60_000, price: 108,
      hourly: { ...current.hourly, observed: { high: 113, low: 99, close: 108 } },
      tenMinute: { ...current.tenMinute, levels: levels(106, 107, 105),
        completed: [{ ...current.tenMinute.completed[0], endTime: current.timestamp - 2 * 60_000, low: 99 }] } };
    const strategy = new CQSStrategy(time => time === current.timestamp ? current : time === previous.timestamp ? previous : undefined,
      { entryTrigger: 'setup-edge', enabledSetups: ['daily-floor-long', 'hourly-breakout-long'] });
    expect(evaluateCQSEntry(previous, strategy.parameters)).toMatchObject({ action: 'entry', reason: 'daily-floor-long' });
    expect(evaluateCQSEntry(current, strategy.parameters)).toMatchObject({ action: 'entry', reason: 'hourly-breakout-long' });
    expect(strategy.evaluate(context(current))).toEqual({ action: 'idle', reason: 'entry-trigger-not-fresh:hourly-breakout-long' });
  });
  test.each(['long', 'short'] as const)('%s books T1 once in steps and keeps full-exit priority', direction => {
    const base = snapshotFor('opening-drive-long');
    const snapshot = direction === 'long' ? base : { ...base, price: 88,
      tenMinute: { ...base.tenMinute, confirmed: { ...base.tenMinute.confirmed!, primaryPointer: -1 as const } },
      twoMinute: { ...base.twoMinute, primaryPointer: -1 as const } };
    const position: ReplayPosition<CQSPositionData> = { id: 'partial', direction, quantity: 3, entryPrice: 100,
      entryTime: session.entryStartTime, protectiveStop: direction === 'long' ? 99 : 120,
      data: { setup: 'opening-drive-long', target1: direction === 'long' ? 110 : 90,
        target2: direction === 'long' ? 130 : 70, target1Reached: false } };
    const strategy = new CQSStrategy(() => snapshot, { target1Booking: 'half', quantityStep: 1 });
    const decision = strategy.evaluate(context(snapshot, position));
    expect(decision).toMatchObject({ action: 'manage', reduce: { quantity: 1, reason: 'target-1-partial' } });
    expect(position.data.target1Reached).toBe(false);
    const afterT1 = { ...position, quantity: 2, data: { ...position.data, target1Reached: true } };
    const later = strategy.evaluate(context(snapshot, afterT1));
    expect(later.action).toBe('manage');
    if (later.action === 'manage') expect(later.reduce).toBeUndefined();
    const target2 = { ...snapshot, price: direction === 'long' ? 131 : 69 };
    expect(new CQSStrategy(() => target2, { target1Booking: 'half' }).evaluate(context(target2, position)))
      .toEqual({ action: 'exit', reason: 'target-2' });
  });
  test.each(setups)('%s produces a valid frozen risk envelope', setup => {
    const snapshot = snapshotFor(setup);
    const strategy = new CQSStrategy(() => snapshot, { enabledSetups: [setup] });
    const result = strategy.evaluate(context(snapshot));
    expect(result.action).toBe('entry');
    if (result.action !== 'entry') throw new Error(`Missing ${setup}`);
    expect(result.data).toMatchObject({ setup, target1Reached: false });
    expect(snapshot.price).toBeGreaterThan(result.entryPriceBounds!.minimumExclusive);
    expect(snapshot.price).toBeLessThan(result.entryPriceBounds!.maximumExclusive);
    expect(result.direction === 'long' ? result.data.target1 <= result.data.target2 : result.data.target1 >= result.data.target2).toBe(true);
    expect(strategy.evaluate(context(snapshot))).toEqual(result);
  });

  test('preserves setup priority, rejects invalid geometry and excludes late or undefined spring entries', () => {
    const snapshot = snapshotFor('opening-drive-long');
    const strategy = new CQSStrategy(() => snapshot);
    expect(strategy.evaluate(context(snapshot))).toMatchObject({ action: 'entry', reason: 'opening-drive-long' });
    const invalid = { ...snapshot, daily: { levels: levels(110, 111, 109) } };
    expect(new CQSStrategy(() => invalid).evaluate(context(invalid))).toMatchObject({ action: 'idle', reason: 'invalid-risk-geometry:opening-drive-long' });
    expect(new CQSStrategy(() => snapshot).evaluate({ ...context(snapshot), asOf: session.entryCutoffTime })).toEqual({ action: 'idle' });
    const spring = snapshotFor('early-spring-long');
    const late = { ...spring, timestamp: spring.timestamp + 60_000 };
    expect(new CQSStrategy(() => late, { enabledSetups: ['early-spring-long'] }).evaluate(context(late))).toEqual({ action: 'idle' });
  });

  test('T1 tightens without partial booking; T2 and synchronized flips exit, without mutating position data', () => {
    const snapshot = snapshotFor('opening-drive-long');
    const position: ReplayPosition<CQSPositionData> = {
      id: 'fixture', direction: 'long', quantity: 10, entryPrice: 100, entryTime: session.entryStartTime,
      protectiveStop: 99, data: { setup: 'opening-drive-long', target1: 110, target2: 130, target1Reached: false },
    };
    const original = JSON.stringify(position);
    const manage = new CQSStrategy(() => snapshot).evaluate(context(snapshot, position));
    expect(manage).toMatchObject({ action: 'manage', data: { target1Reached: true } });
    if (manage.action !== 'manage') throw new Error('Expected management');
    expect(manage.protectiveStop).toBeGreaterThanOrEqual(position.protectiveStop!);
    expect(JSON.stringify(position)).toBe(original);
    const afterTarget1 = { ...position, protectiveStop: 107, data: { ...position.data, target1Reached: true } };
    const nextSnapshot = { ...snapshot, twoMinute: { ...snapshot.twoMinute,
      levels: { ...snapshot.twoMinute.levels, support1: 109 } } };
    const held = new CQSStrategy(() => nextSnapshot).evaluate(context(nextSnapshot, afterTarget1));
    expect(held).toMatchObject({ action: 'manage', protectiveStop: 107 });
    const target = { ...snapshot, price: 131 };
    expect(new CQSStrategy(() => target).evaluate(context(target, position))).toEqual({ action: 'exit', reason: 'target-2' });
    const flipped = { ...snapshot, tenMinute: { ...snapshot.tenMinute, confirmed: { ...snapshot.tenMinute.confirmed!, primaryPointer: -1 as const } },
      twoMinute: { ...snapshot.twoMinute, primaryPointer: -1 as const } };
    expect(new CQSStrategy(() => flipped).evaluate(context(flipped, position))).toEqual({ action: 'exit', reason: 'synchronized-flip' });
  });
});
