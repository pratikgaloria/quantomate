import { ReplayDecision } from '@quantomate/core';
import { findCQSEntry } from './entrySetups';
import { CQSParameters, CQSPositionData, CQSSnapshot } from './types';

export type CQSEntryDecision = Extract<ReplayDecision<CQSPositionData>, { action: 'entry' | 'idle' }>;

/** Existing setup priority and risk envelope, independent of position/trigger state. */
export function evaluateCQSEntry(snapshot: CQSSnapshot, parameters: Required<CQSParameters>): CQSEntryDecision {
  const candidate = findCQSEntry(snapshot, parameters);
  if (!candidate) return { action: 'idle' };
  const isLong = candidate.direction === 'long';
  const stop = isLong ? Math.max(candidate.initialStop, candidate.trailingStop) : Math.min(candidate.initialStop, candidate.trailingStop);
  const { target1, target2 } = candidate;
  const valid = isLong ? stop < snapshot.price && snapshot.price < target1 && target1 <= target2
    : stop > snapshot.price && snapshot.price > target1 && target1 >= target2;
  if (!valid || ![stop, target1, target2].every(value => Number.isFinite(value) && value > 0)) {
    return { action: 'idle', reason: `invalid-risk-geometry:${candidate.setup}` };
  }
  return { action: 'entry', direction: candidate.direction, protectiveStop: stop,
    entryPriceBounds: { minimumExclusive: isLong ? stop : target1, maximumExclusive: isLong ? target1 : stop },
    data: { setup: candidate.setup, target1, target2, target1Reached: false }, reason: candidate.setup };
}

/** Per-setup valid-condition edge; a change in the priority winner is not a new signal. */
export function applyCQSEntryTrigger(snapshot: CQSSnapshot, decision: CQSEntryDecision,
  parameters: Required<CQSParameters>, snapshotAt: (timestamp: number) => CQSSnapshot | undefined): CQSEntryDecision {
  if (parameters.entryTrigger === 'persistent' || decision.action !== 'entry') return decision;
  const index = snapshot.session.twoMinute.findIndex(window => window.endTime === snapshot.timestamp);
  if (index < 1) throw new Error('CQS setup-edge requires an aligned Q decision');
  const previousTime = snapshot.session.twoMinute[index - 1].endTime;
  if (previousTime < snapshot.session.entryStartTime) return decision;
  const previous = snapshotAt(previousTime);
  if (!previous || previous.timestamp !== previousTime || previous.session.sessionId !== snapshot.session.sessionId) {
    throw new Error('CQS setup-edge requires the preceding eligible Q snapshot');
  }
  const previousDecision = evaluateCQSEntry(previous, { ...parameters, enabledSetups: [decision.data.setup] });
  return previousDecision.action === 'entry'
    ? { action: 'idle', reason: `entry-trigger-not-fresh:${decision.data.setup}` } : decision;
}
