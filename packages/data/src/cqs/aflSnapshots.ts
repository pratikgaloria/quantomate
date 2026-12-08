import { Bar } from '@quantomate/core';
import { calculateCQSAflCycle, CQSAflSnapshot, CQSSessionSchedule } from '@quantomate/library';
import { FrameObservation, latestAvailable } from './timeline';

type Snapshot = Omit<CQSAflSnapshot, 'zoneTolerance'>;

export function buildCQSAflSnapshots(
  sessions: readonly CQSSessionSchedule[],
  minutes: ReadonlyMap<number, Bar>,
  frames: {
    weekly: readonly FrameObservation[];
    daily: readonly FrameObservation[];
    hourly: readonly FrameObservation[];
    tenMinute: readonly FrameObservation[];
    twoMinute: readonly FrameObservation[];
  },
): ReadonlyMap<number, Snapshot> {
  const minuteMs = 60_000;
  const buildLookup = (frame: readonly FrameObservation[]) => {
    const states = calculateCQSAflCycle(frame.map(item => item.bar));
    return new Map(frame.map((item, index) => [item.availableAt, states[index + 1]]));
  };
  const weekly = buildLookup(frames.weekly), daily = buildLookup(frames.daily), hourly = buildLookup(frames.hourly);
  const qStates = calculateCQSAflCycle(frames.twoMinute.map(item => item.bar));
  const qIndex = new Map(frames.twoMinute.map((item, index) => [item.availableAt, index]));
  const tIndexByStart = new Map(frames.tenMinute.map((item, index) => [item.bar.timestamp, index]));
  const snapshots = new Map<number, Snapshot>();

  for (const session of sessions) {
    let tenMinuteIndex = 0;
    for (const q of session.twoMinute) {
      if (q.endTime < session.entryStartTime || q.endTime >= session.entryCutoffTime) continue;
      const index = qIndex.get(q.endTime);
      if (index === undefined) continue;
      const state = qStates[index]; // Q levels and pointer belong to the period being closed.
      while (session.tenMinute[tenMinuteIndex].endTime < q.endTime) tenMinuteIndex++;
      const t = session.tenMinute[tenMinuteIndex];
      const tIndex = tIndexByStart.get(t.startTime);
      const w = weekly.get(latestAvailable(frames.weekly, q.endTime - 1)?.availableAt ?? -1);
      const d = daily.get(latestAvailable(frames.daily, q.endTime - 1)?.availableAt ?? -1);
      const h = hourly.get(latestAvailable(frames.hourly, q.endTime - 1)?.availableAt ?? -1);
      if (tIndex === undefined || tIndex < 2 || !state.levels || !d?.levels || !h?.levels || !w) continue;

      let high = -Infinity, low = Infinity;
      for (let time = t.startTime; time < q.endTime; time += minuteMs) {
        const bar = minutes.get(time)!;
        high = Math.max(high, bar.high);
        low = Math.min(low, bar.low);
      }
      snapshots.set(q.endTime, {
        weekly: w, daily: { ...d, ...d.levels }, hourly: { ...h, ...h.levels },
        close: frames.twoMinute[index].bar.close, pointer: state.pointer, twoMinute: state.levels,
        probeBars: [{ high, low }, frames.tenMinute[tIndex - 1].bar, frames.tenMinute[tIndex - 2].bar],
      });
    }
  }
  return snapshots;
}
