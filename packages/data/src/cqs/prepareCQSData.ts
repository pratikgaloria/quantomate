import { Bar } from '@quantomate/core';
import { createCQSSessionSchedule } from '@quantomate/library';
import { aggregateBars, AggregationWindow } from '../aggregation';
import { buildCQSAflSnapshots } from './aflSnapshots';
import { prepareMacroHistory } from './macroHistory';
import { PrepareCQSRequest, PreparedCQSData } from './types';

const MINUTE = 60_000;

/** Prepare once; each snapshot is assembled exclusively from observations available at its time. */
export function prepareCQSData(request: PrepareCQSRequest): PreparedCQSData {
  const macroPolicy = request.macroPolicy ?? { basis: 'baseline-mixed' as const };
  if (!['baseline-mixed', 'provider-daily'].includes(macroPolicy.basis)) throw new Error('Unknown CQS macro policy');
  if (macroPolicy.basis === 'provider-daily' && (!request.dailyCalendar || request.dailyCalendar.endDate < request.endDate)) {
    throw new Error('Provider-daily calendar must cover the entire requested range');
  }
  if (macroPolicy.basis === 'provider-daily' && request.tradingDates.some(date =>
    !request.dailyCalendar!.tradingDates.includes(date))) {
    throw new Error('Every intraday session requires a provider daily candle in the complete calendar');
  }
  const schedules = request.tradingDates.map(createCQSSessionSchedule);
  if (!schedules.length || schedules.some((schedule, index) => index > 0 && schedule.openTime <= schedules[index - 1].openTime)) {
    throw new Error('CQS trading dates must be nonempty, unique and chronological');
  }
  const asOf = request.minuteBars.length ? request.minuteBars[request.minuteBars.length - 1].timestamp + MINUTE : 0;
  const aggregate = (windows: readonly AggregationWindow[]) => {
    const result = aggregateBars({ sourceBars: request.minuteBars, windows, sourceIntervalMs: MINUTE, asOf });
    const incomplete = result.find(candle => candle.coverage !== 'complete');
    if (incomplete) throw new Error(`Incomplete CQS source: ${incomplete.window.sessionId} at ${incomplete.window.startTime}; ${incomplete.missingSourceBars} missing minutes`);
    return result.map(candle => ({ bar: candle.bar! as Bar, availableAt: candle.availableAt }));
  };
  const twoMinuteTimeline = aggregate(schedules.flatMap(schedule => [...schedule.twoMinute]));
  const tenMinuteTimeline = aggregate(schedules.flatMap(schedule => [...schedule.tenMinute]));
  const hourlyTimeline = aggregate(schedules.flatMap(schedule => [...schedule.hourly]));
  const intradayDaily = aggregate(schedules.map(schedule => schedule.daily));
  if (new Set(request.dailyHistory.map(candle => candle.sessionDate)).size !== request.dailyHistory.length) {
    throw new Error('Daily CQS history contains duplicate session dates');
  }
  const dailyByDate = new Map(request.dailyHistory.map(candle => [candle.sessionDate, candle]));
  const dailyReconciliation: Array<{ sessionId: string; maximumPriceDifference: number }> = [];
  for (let index = 0; index < schedules.length; index++) {
    const previous = dailyByDate.get(schedules[index].sessionId);
    if (previous) {
      const minuteDaily = intradayDaily[index].bar;
      const maximumPriceDifference = Math.max(...(['open', 'high', 'low', 'close'] as const)
        .map(field => Math.abs(previous.bar[field] - minuteDaily[field])));
      dailyReconciliation.push({ sessionId: schedules[index].sessionId, maximumPriceDifference });
    }
    if (macroPolicy.basis === 'baseline-mixed') {
      dailyByDate.set(schedules[index].sessionId, { sessionDate: schedules[index].sessionId, bar: intradayDaily[index].bar });
    }
  }
  const macro = prepareMacroHistory([...dailyByDate.values()].sort((a, b) => a.sessionDate.localeCompare(b.sessionDate)),
    macroPolicy, request.dailyCalendar);
  const sessions = schedules.filter(schedule => schedule.sessionId >= request.startDate && schedule.sessionId <= request.endDate);
  if (!sessions.length) throw new Error('No complete CQS sessions in the requested range');
  const snapshots = buildCQSAflSnapshots(sessions, new Map(request.minuteBars.map(bar => [bar.timestamp, bar])), {
    weekly: macro.weekly, daily: macro.daily, hourly: hourlyTimeline,
    tenMinute: tenMinuteTimeline, twoMinute: twoMinuteTimeline,
  });
  if (!snapshots.size) throw new Error('Insufficient CQS warmup for the requested sessions');
  const decisionTimes = sessions.flatMap(session => Array.from(
    { length: (session.squareOffTime - session.openTime) / MINUTE - 1 },
    (_, index) => session.openTime + (index + 1) * MINUTE,
  ));
  return { sessions, minuteBars: request.minuteBars, decisionTimes, dailyReconciliation,
    snapshotAt: timestamp => snapshots.get(timestamp) };
}
