import { Bar } from '@quantomate/core';

export interface FrameObservation {
  readonly bar: Bar;
  readonly availableAt: number;
}

export function latestAvailable(timeline: readonly FrameObservation[], timestamp: number): FrameObservation | undefined {
  let left = 0, right = timeline.length - 1, result = -1;
  while (left <= right) {
    const middle = Math.floor((left + right) / 2);
    if (timeline[middle].availableAt <= timestamp) { result = middle; left = middle + 1; }
    else right = middle - 1;
  }
  return result < 0 ? undefined : timeline[result];
}
