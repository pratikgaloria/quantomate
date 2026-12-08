import { Bar } from '@quantomate/core';
import { AggregatedWindow, AggregationWindow } from './types';

/** Inputs are deliberately explicit: no provider routing, cache access or guessed session calendar. */
export interface AggregateBarsRequest {
  readonly sourceBars: readonly Bar[];
  readonly windows: readonly AggregationWindow[];
  readonly sourceIntervalMs: number;
  readonly asOf: number;
}

function validateRequest(request: AggregateBarsRequest): void {
  const { sourceBars, windows, sourceIntervalMs, asOf } = request;
  if (!Number.isSafeInteger(sourceIntervalMs) || sourceIntervalMs <= 0 || !Number.isSafeInteger(asOf)) {
    throw new Error('Aggregation requires a positive integer interval and an integer asOf timestamp');
  }
  let previousTimestamp = -Infinity;
  for (const bar of sourceBars) {
    if (!Number.isSafeInteger(bar.timestamp) || bar.timestamp % sourceIntervalMs !== 0 || bar.timestamp <= previousTimestamp) {
      throw new Error('Source bars must have unique, increasing, interval-aligned opening timestamps');
    }
    if (![bar.open, bar.high, bar.low, bar.close, bar.volume].every(Number.isFinite)
      || bar.low > Math.min(bar.open, bar.close) || bar.high < Math.max(bar.open, bar.close)
      || bar.low > bar.high || bar.volume < 0) {
      throw new Error(`Invalid OHLCV source bar at ${bar.timestamp}`);
    }
    previousTimestamp = bar.timestamp;
  }
  let previousEnd = -Infinity;
  for (const window of windows) {
    if (!window.sessionId || !Number.isSafeInteger(window.startTime) || !Number.isSafeInteger(window.endTime)
      || window.startTime < previousEnd || window.endTime <= window.startTime
      || window.startTime % sourceIntervalMs !== 0 || window.endTime % sourceIntervalMs !== 0) {
      throw new Error('Aggregation windows must be ordered, non-overlapping and aligned to source bars');
    }
    previousEnd = window.endTime;
  }
}

/**
 * Aggregate opening-stamped bars in O(source bars + windows). Only source bars
 * whose END is <= asOf contribute. Incomplete windows never publish a bar;
 * observedBar is explicitly provisional and must not seed confirmed indicators.
 */
export function aggregateBars(request: AggregateBarsRequest): AggregatedWindow[] {
  validateRequest(request);
  const { sourceBars, windows, sourceIntervalMs, asOf } = request;
  let sourceIndex = 0;
  return windows.map(window => {
    while (sourceIndex < sourceBars.length && sourceBars[sourceIndex].timestamp < window.startTime) sourceIndex++;
    let observedBar: Bar | undefined;
    let observedSourceBars = 0;
    while (sourceIndex < sourceBars.length) {
      const source = sourceBars[sourceIndex];
      if (source.timestamp >= window.endTime || source.timestamp + sourceIntervalMs > asOf) break;
      if (!observedBar) {
        observedBar = { ...source, timestamp: window.startTime };
      } else {
        observedBar.high = Math.max(observedBar.high, source.high);
        observedBar.low = Math.min(observedBar.low, source.low);
        observedBar.close = source.close;
        observedBar.volume += source.volume;
      }
      observedSourceBars++;
      sourceIndex++;
    }
    const expectedSourceBars = (window.endTime - window.startTime) / sourceIntervalMs;
    const elapsedSourceBars = Math.max(0, Math.floor((Math.min(asOf, window.endTime) - window.startTime) / sourceIntervalMs));
    const missingSourceBars = elapsedSourceBars - observedSourceBars;
    const coverage = asOf < window.endTime ? 'pending' : (missingSourceBars === 0 ? 'complete' : 'incomplete');
    return {
      window: { ...window },
      availableAt: window.endTime,
      expectedSourceBars,
      observedSourceBars,
      missingSourceBars,
      coverage,
      bar: coverage === 'complete' ? observedBar : undefined,
      observedBar,
    };
  });
}
