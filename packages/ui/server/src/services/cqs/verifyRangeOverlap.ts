import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { prepareCQSData } from '@quantomate/data';
import { CQSParameters, CQSStrategy } from '@quantomate/library';
import { CQSDataSet } from './marketData';

/** Shift the minute warmup while retaining exactly the same macro seed and provider calendar. */
export function verifyCQSRangeOverlap(data: CQSDataSet, parameters: CQSParameters = {}) {
  if (data.macroPolicy?.basis !== 'provider-daily') return [];
  const full = prepareCQSData(data), sessions = full.sessions;
  const fullStrategy = new CQSStrategy(time => full.snapshotAt(time), parameters);
  const startDates = [...new Set([.25, .5, .75].map(fraction => sessions[Math.floor((sessions.length - 1) * fraction)].sessionId))];
  return startDates.filter(date => date > data.startDate).map(startDate => {
    const seedDates = data.tradingDates.filter(date => date < startDate).slice(-2);
    assert.equal(seedDates.length, 2);
    const firstMinute = Date.parse(`${seedDates[0]}T09:15:00+05:30`);
    const shorter = prepareCQSData({ ...data, startDate, tradingDates: data.tradingDates.filter(date => date >= seedDates[0]),
      minuteBars: data.minuteBars.filter(bar => bar.timestamp >= firstMinute) });
    const shorterStrategy = new CQSStrategy(time => shorter.snapshotAt(time), parameters);
    let fullSnapshotsDiffering = 0, flatDecisionsDiffering = 0, differencesAfterFirstSession = 0;
    let lastDifference: number | undefined;
    for (const time of shorter.decisionTimes) {
      const actual = shorter.snapshotAt(time)!, expected = full.snapshotAt(time)!;
      assert.deepEqual(actual.daily, expected.daily, 'Daily state must not change with minute warmup range');
      assert.deepEqual(actual.weekly, expected.weekly, 'Weekly state must not change with minute warmup range');
      if (!isDeepStrictEqual(actual, expected)) {
        fullSnapshotsDiffering++; lastDifference = time;
        if (time >= shorter.sessions[0].closeTime) differencesAfterFirstSession++;
      }
      const context = { asOf: time, market: { length: 0, at: () => undefined }, equity: 100_000 };
      if (!isDeepStrictEqual(shorterStrategy.evaluate(context), fullStrategy.evaluate(context))) flatDecisionsDiffering++;
    }
    return { startDate, macroSeed: data.macroPolicy, snapshotsChecked: shorter.decisionTimes.length,
      fullSnapshotsDiffering, differencesAfterFirstSession, flatDecisionsDiffering,
      lastDifferenceIST: lastDifference ? new Date(lastDifference + 330 * 60_000).toISOString().replace('Z', '+05:30') : null };
  });
}
