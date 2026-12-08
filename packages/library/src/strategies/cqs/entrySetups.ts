import { CQSEntryCandidate, CQSParameters, CQSSnapshot } from './types';

/** Reference module priority; no global synchronization filter is added to spring. */
export function findCQSEntry(snapshot: CQSSnapshot, params: Required<CQSParameters>): CQSEntryCandidate | undefined {
  const { price, hourly, daily, tenMinute, twoMinute, session, timestamp } = snapshot;
  const hourlyResistance = hourly.levels.resistance1, hourlySupport = hourly.levels.support1;
  const dailyResistance = daily.levels.resistance1, dailySupport = daily.levels.support1;
  const tenMinuteResistance = tenMinute.levels.resistance1, tenMinuteSupport = tenMinute.levels.support1;
  const twoMinuteResistance = twoMinute.levels.resistance1, twoMinuteSupport = twoMinute.levels.support1;
  const bullSync = tenMinute.confirmed?.primaryPointer === 1 && twoMinute.primaryPointer === 1;
  const bearSync = tenMinute.confirmed?.primaryPointer === -1 && twoMinute.primaryPointer === -1;
  const buffer = params.stopBufferPoints;
  const allowed = (setup: CQSEntryCandidate['setup'], direction: 'long' | 'short') =>
    params.enabledSetups.includes(setup) && (params.direction === 'both' || params.direction === direction);
  const long = (setup: CQSEntryCandidate['setup'], stop: number, target1: number, target2: number): CQSEntryCandidate =>
    ({ setup, direction: 'long', initialStop: stop, trailingStop: twoMinuteSupport, target1, target2 });
  const short = (setup: CQSEntryCandidate['setup'], stop: number, target1: number, target2: number): CQSEntryCandidate =>
    ({ setup, direction: 'short', initialStop: stop, trailingStop: twoMinuteResistance, target1, target2 });
  if (timestamp < session.hourly[0].endTime) {
    if (allowed('opening-drive-long', 'long') && snapshot.openingPrice > snapshot.openingHourlyLevels.resistance1
      && price >= hourlyResistance && bullSync && (price > twoMinuteResistance || price > tenMinuteResistance)) {
      return long('opening-drive-long', hourlyResistance - buffer, dailyResistance, daily.levels.resistance2);
    }
    if (allowed('opening-breakdown-short', 'short') && snapshot.openingPrice < snapshot.openingHourlyLevels.support1
      && price < hourlySupport && bearSync && price < tenMinuteSupport) {
      return short('opening-breakdown-short', hourlySupport + buffer, daily.levels.pivot, dailySupport);
    }
  }
  const completed = tenMinute.completed;
  const current = completed[completed.length - 1];
  if (allowed('early-spring-long', 'long') && (completed.length === 2 || completed.length === 3)
    && current.endTime === timestamp) {
    const openingSupport = snapshot.openingHourlyLevels.support1;
    const prior = completed.slice(0, -1);
    if (prior.some(bar => bar.low < openingSupport) && current.close > openingSupport && twoMinute.primaryPointer === 1) {
      return long('early-spring-long', Math.min(...completed.map(bar => bar.low)) - buffer, tenMinuteResistance, hourlyResistance);
    }
  }
  const touchedCeiling = (current && current.high >= dailyResistance - params.touchTolerancePoints)
    || (hourly.observed && hourly.observed.high >= dailyResistance - params.touchTolerancePoints);
  if (allowed('daily-ceiling-short', 'short') && touchedCeiling && price < dailyResistance && twoMinute.primaryPointer === -1
    && (tenMinute.confirmed?.primaryPointer === -1 || price < tenMinuteSupport)) {
    return short('daily-ceiling-short', dailyResistance + buffer, hourlySupport, daily.levels.pivot);
  }
  const touchedFloor = (current && current.low <= dailySupport + params.touchTolerancePoints)
    || (hourly.observed && hourly.observed.low <= dailySupport + params.touchTolerancePoints);
  if (allowed('daily-floor-long', 'long') && touchedFloor && price > dailySupport && twoMinute.primaryPointer === 1
    && (tenMinute.confirmed?.primaryPointer === 1 || price > tenMinuteResistance)) {
    return long('daily-floor-long', dailySupport - buffer, hourlyResistance, daily.levels.pivot);
  }
  if (allowed('hourly-breakout-long', 'long') && current && current.close > hourlyResistance && price > tenMinuteResistance && bullSync
    && price < dailyResistance - params.minimumBreakoutRoomPoints) {
    return long('hourly-breakout-long', Math.min(hourlyResistance, tenMinuteSupport) - buffer, dailyResistance, daily.levels.resistance2);
  }
  if (allowed('hourly-rejection-short', 'short') && hourly.confirmed?.flow === -1
    && price < hourlyResistance && bearSync && (price < tenMinuteSupport || price < hourlySupport)) {
    return short('hourly-rejection-short', hourlyResistance + buffer, hourlySupport, dailySupport);
  }
  return undefined;
}
