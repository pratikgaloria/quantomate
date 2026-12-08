import { ReplayContext, ReplayDecision, ReplayStrategy, partialExitQuantity } from '@quantomate/core';
import { classifyCQSLocation } from '../../indicators/cqs';
import { applyCQSEntryTrigger, evaluateCQSEntry } from './entryDecision';
import { CQSParameters, CQSPositionData, CQSSetup, CQSSnapshot } from './types';

export const CQS_VARIANT = 'cqs-v1-no-partials-confirmed';
export const CQS_SETUPS: readonly CQSSetup[] = [
  'opening-drive-long', 'opening-breakdown-short', 'early-spring-long', 'daily-ceiling-short',
  'daily-floor-long', 'hourly-breakout-long', 'hourly-rejection-short',
];

/** Stateless decisions over as-of snapshots; the shared replay owns filled positions. */
export class CQSStrategy implements ReplayStrategy<CQSPositionData> {
  readonly name = 'CQS';
  readonly parameters: Required<CQSParameters>;

  constructor(
    private readonly snapshotAt: (timestamp: number) => CQSSnapshot | undefined,
    parameters: CQSParameters = {}
  ) {
    this.parameters = {
      entryTrigger: parameters.entryTrigger ?? 'persistent',
      target1Booking: parameters.target1Booking ?? 'none', quantityStep: parameters.quantityStep ?? 1,
      direction: parameters.direction ?? 'both', stopBufferPoints: parameters.stopBufferPoints ?? 15,
      touchTolerancePoints: parameters.touchTolerancePoints ?? 10,
      minimumBreakoutRoomPoints: parameters.minimumBreakoutRoomPoints ?? 25,
      trailingActivationPoints: parameters.trailingActivationPoints ?? 20,
      enabledSetups: [...(parameters.enabledSetups ?? CQS_SETUPS)],
    };
    if (!['long', 'short', 'both'].includes(this.parameters.direction)
      || !['persistent', 'setup-edge'].includes(this.parameters.entryTrigger)
      || !['none', 'half'].includes(this.parameters.target1Booking)
      || !Number.isFinite(this.parameters.quantityStep) || this.parameters.quantityStep <= 0
      || [this.parameters.stopBufferPoints, this.parameters.touchTolerancePoints,
        this.parameters.minimumBreakoutRoomPoints, this.parameters.trailingActivationPoints]
        .some(value => !Number.isFinite(value) || value < 0)
      || this.parameters.enabledSetups.some(setup => !CQS_SETUPS.includes(setup))) {
      throw new Error('Invalid CQS direction, setup selection or point parameters');
    }
  }

  evaluate(context: ReplayContext<CQSPositionData>): ReplayDecision<CQSPositionData> {
    const snapshot = this.snapshotAt(context.asOf);
    if (!snapshot || snapshot.timestamp !== context.asOf) return { action: 'idle' };
    const position = context.position;
    if (position) return this.manage(snapshot, position);
    if (context.asOf < snapshot.session.entryStartTime || context.asOf >= snapshot.session.entryCutoffTime) return { action: 'idle' };
    return applyCQSEntryTrigger(snapshot, evaluateCQSEntry(snapshot, this.parameters), this.parameters, this.snapshotAt);
  }

  private manage(snapshot: CQSSnapshot, position: NonNullable<ReplayContext<CQSPositionData>['position']>): ReplayDecision<CQSPositionData> {
    if (position.protectiveStop === undefined) throw new Error('CQS positions require a protective stop');
    const isLong = position.direction === 'long';
    const price = snapshot.price;
    const opposed = isLong ? -1 : 1;
    if (isLong ? price <= position.protectiveStop : price >= position.protectiveStop) return { action: 'exit', reason: 'protective-stop' };
    if (snapshot.tenMinute.confirmed?.primaryPointer === opposed && snapshot.twoMinute.primaryPointer === opposed) {
      return { action: 'exit', reason: 'synchronized-flip' };
    }
    if (isLong ? price >= position.data.target2 : price <= position.data.target2) return { action: 'exit', reason: 'target-2' };
    const reachedTarget1Now = !position.data.target1Reached && (isLong ? price >= position.data.target1 : price <= position.data.target1);
    const reachedTarget1 = position.data.target1Reached || reachedTarget1Now;
    let stop = position.protectiveStop;
    const twoMinuteLevels = snapshot.twoMinute.levels;
    const tenMinuteLevels = snapshot.tenMinute.levels;
    if (reachedTarget1Now) {
      stop = isLong ? Math.max(stop, position.entryPrice, tenMinuteLevels.support1, twoMinuteLevels.support1)
        : Math.min(stop, position.entryPrice, tenMinuteLevels.resistance1, twoMinuteLevels.resistance1);
    } else if ((price - position.entryPrice) * (isLong ? 1 : -1) > this.parameters.trailingActivationPoints) {
      const location = classifyCQSLocation(price, snapshot.hourly.levels);
      const level = isLong ? (location === 4 ? twoMinuteLevels.support1 : tenMinuteLevels.support1)
        : (location === 1 ? twoMinuteLevels.resistance1 : tenMinuteLevels.resistance1);
      stop = isLong ? Math.max(stop, level) : Math.min(stop, level);
    }
    const reduction = reachedTarget1Now && this.parameters.target1Booking === 'half'
      ? partialExitQuantity(position.quantity, .5, this.parameters.quantityStep) : 0;
    return { action: 'manage', protectiveStop: stop, data: { ...position.data, target1Reached: reachedTarget1 },
      ...(reduction > 0 ? { reduce: { quantity: reduction, reason: 'target-1-partial' } } : {}) };
  }
}
