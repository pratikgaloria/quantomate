import { Bar } from '@quantomate/core';
import { calculatePivotLevels, CQSSnapshot, CQSSessionSchedule, createCQSSessionSchedule } from '@quantomate/library';
import { aggregateBars, AggregationWindow } from '../aggregation';
import { prepareMacroHistory } from './macroHistory';
import { buildConfirmedTimeline, FrameObservation, latestAvailable } from './timeline';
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
  const twoMinuteTimeline = buildConfirmedTimeline(aggregate(schedules.flatMap(schedule => [...schedule.twoMinute])));
  const tenMinuteTimeline = buildConfirmedTimeline(aggregate(schedules.flatMap(schedule => [...schedule.tenMinute])));
  const hourlyTimeline = buildConfirmedTimeline(aggregate(schedules.flatMap(schedule => [...schedule.hourly])));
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
  const dailyTimeline = buildConfirmedTimeline(macro.daily), weeklyTimeline = buildConfirmedTimeline(macro.weekly);
  const sessions = schedules.filter(schedule => schedule.sessionId >= request.startDate && schedule.sessionId <= request.endDate);
  if (!sessions.length) throw new Error('No complete CQS sessions in the requested range');
  const sessionIndex = new Map(schedules.map((schedule, index) => [schedule.sessionId, index]));
  const observationByStart = new Map(request.minuteBars.map(bar => [bar.timestamp, bar]));
  const tenMinuteBySession = new Map<string, Array<{
    high: number; low: number; close: number; startTime: number; endTime: number; sessionId: string;
  }>>();
  for (const candle of tenMinuteTimeline) {
    const sessionId = new Date(candle.bar.timestamp + 330 * MINUTE).toISOString().slice(0, 10);
    const completed = tenMinuteBySession.get(sessionId) ?? [];
    completed.push({ high: candle.bar.high, low: candle.bar.low, close: candle.bar.close,
      startTime: candle.bar.timestamp, endTime: candle.availableAt, sessionId });
    tenMinuteBySession.set(sessionId, completed);
  }
  const snapshotCache = new Map<number, CQSSnapshot>();

  const buildSnapshot = (timestamp: number, session: CQSSessionSchedule): CQSSnapshot | undefined => {
    const currentQ = latestAvailable(twoMinuteTimeline, timestamp), currentT = latestAvailable(tenMinuteTimeline, timestamp);
    const currentH = latestAvailable(hourlyTimeline, timestamp), currentD = latestAvailable(dailyTimeline, timestamp), currentW = latestAvailable(weeklyTimeline, timestamp);
    const previousSession = schedules[(sessionIndex.get(session.sessionId) ?? 0) - 1];
    if (!previousSession || !currentQ?.state || !currentT?.state || !currentH?.state || !currentD?.state || !currentW?.state) return undefined;
    const openingSeed = latestAvailable(hourlyTimeline, previousSession.closeTime);
    if (!openingSeed || openingSeed.availableAt !== previousSession.closeTime) return undefined;
    const activeHour = session.hourly.find(window => window.startTime <= timestamp && timestamp < window.endTime);
    let observed: { high: number; low: number; close: number } | undefined;
    if (activeHour) {
      for (let time = activeHour.startTime; time + MINUTE <= timestamp; time += MINUTE) {
        const bar = observationByStart.get(time)!;
        observed = observed ? { high: Math.max(observed.high, bar.high), low: Math.min(observed.low, bar.low), close: bar.close }
          : { high: bar.high, low: bar.low, close: bar.close };
      }
    }
    const completed = tenMinuteBySession.get(session.sessionId)!.filter(candle => candle.endTime <= timestamp);
    const view = (candle: FrameObservation) => ({ levels: calculatePivotLevels(candle.bar), confirmed: candle.state });
    return {
      timestamp, price: currentQ.bar.close, session,
      openingPrice: observationByStart.get(session.openTime)!.open,
      openingHourlyLevels: calculatePivotLevels(openingSeed.bar),
      weekly: view(currentW), daily: view(currentD), hourly: { ...view(currentH), observed },
      tenMinute: { ...view(currentT), completed }, twoMinute: currentQ.state,
    };
  };
  const decisionTimes = sessions.flatMap(session => session.twoMinute
    .filter(window => window.endTime >= session.entryStartTime && window.endTime < session.squareOffTime)
    .map(window => {
      const snapshot = buildSnapshot(window.endTime, session);
      if (!snapshot) throw new Error(`Insufficient CQS warmup at ${new Date(window.endTime).toISOString()}; supply a preceding complete intraday session and several weeks of daily history`);
      snapshotCache.set(window.endTime, snapshot);
      return window.endTime;
    }));
  return { sessions, minuteBars: request.minuteBars, decisionTimes, dailyReconciliation, snapshotAt: timestamp => snapshotCache.get(timestamp) };
}
