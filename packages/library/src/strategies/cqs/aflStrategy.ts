import { ReplayContext, ReplayDecision, ReplayStrategy } from '@quantomate/core';
import { CQSAflMarketFilters, CQSAflPresetFrames, CQSAflSetupInput, evaluateCQSAflPresetGates, evaluateCQSAflSetups, passesCQSAflMarketGate } from './aflSetups';

export const CQS_AFL_VARIANT = 'cqs-afl-presets-confirmed';
export const CQS_AFL_SETUP_IDS = [1, 2, 3, 4, -1, -2, -3, -4] as const;
export type CQSAflSetup = typeof CQS_AFL_SETUP_IDS[number];
export type CQSAflSnapshot = CQSAflSetupInput & CQSAflPresetFrames;
export interface CQSAflPositionData { readonly setup: CQSAflSetup | 'direct'; }

export class CQSAflStrategy implements ReplayStrategy<CQSAflPositionData> {
  readonly name = 'CQS AFL Presets';

  constructor(
    private readonly snapshotAt: (timestamp: number) => Omit<CQSAflSnapshot, 'zoneTolerance'> | undefined,
    private readonly options: {
      readonly buffer: number;
      readonly tolerance: number;
      readonly direction: 'both' | 'long' | 'short';
      readonly setup?: CQSAflSetup;
      readonly presets?: boolean;
      readonly direct?: boolean;
      readonly marketFilters?: CQSAflMarketFilters;
    },
  ) {
    if (!Number.isInteger(options.buffer) || options.buffer < 15 || options.buffer > 25
      || !Number.isInteger(options.tolerance) || options.tolerance < 5 || options.tolerance > 30
      || !['both', 'long', 'short'].includes(options.direction)
      || (options.setup !== undefined && !CQS_AFL_SETUP_IDS.includes(options.setup))) {
      throw new Error('Invalid CQS AFL buffer, touch tolerance, direction or setup');
    }
  }

  evaluate(context: ReplayContext<CQSAflPositionData>): ReplayDecision<CQSAflPositionData> {
    const position = context.position;
    const close = context.market.at(context.market.length - 1)!.close;
    const { buffer, tolerance, direction, setup: enabled } = this.options;
    if (position) {
      const sign = position.direction === 'long' ? 1 : -1;
      const previousStop = position.protectiveStop ?? position.entryPrice - sign * buffer;
      if (sign * (close - previousStop) <= 0) return { action: 'exit', reason: 'protective-stop' };
      const steps = Math.max(0, Math.floor(sign * (close - position.entryPrice) / buffer));
      const proposed = position.entryPrice + sign * (steps - 1) * buffer;
      return { action: 'manage', protectiveStop: sign * Math.max(sign * previousStop, sign * proposed), data: position.data };
    }

    const snapshot = this.snapshotAt(context.asOf);
    if (!snapshot || !passesCQSAflMarketGate(snapshot, this.options.marketFilters ?? {})) return { action: 'idle' };
    if (this.options.direct) {
      return { action: 'entry', direction: direction === 'short' ? 'short' : 'long',
        data: { setup: 'direct' }, reason: 'afl-direct' };
    }
    const setups = evaluateCQSAflSetups({ ...snapshot, zoneTolerance: tolerance });
    const gates = evaluateCQSAflPresetGates(snapshot);
    const setup = CQS_AFL_SETUP_IDS.find(id => setups[id] && (this.options.presets === false || gates[id]) && (enabled === undefined || enabled === id)
      && (direction === 'both' || direction === (id > 0 ? 'long' : 'short')));
    return setup === undefined ? { action: 'idle' }
      : { action: 'entry', direction: setup > 0 ? 'long' : 'short', data: { setup }, reason: `afl-setup:${setup}` };
  }
}
