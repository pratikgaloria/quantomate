import { BarSeries } from '../barSeries';
import { ReplayMarketView } from './types';

/** Each view captures its observed prefix, including when retained by a strategy. */
export function createReplayMarketView(source: BarSeries, observedLength: number): ReplayMarketView {
  return Object.freeze({
    length: observedLength,
    at(index: number) {
      if (!Number.isInteger(index)) return undefined;
      const resolved = index < 0 ? observedLength + index : index;
      if (resolved < 0 || resolved >= observedLength) return undefined;
      return Object.freeze({ ...source.at(resolved)! });
    },
  });
}

/** Own copies at strategy boundaries; mutable nested user data cannot alter the ledger. */
export function copyReplayValue<T>(value: T): T {
  return structuredClone(value);
}
