import { BarSeries } from '../barSeries';
import { ReplaySettings } from './types';
import { isQuantityAligned } from './quantity';

/** Reject malformed inputs. Missing observations are reported separately by the replay. */
export function validateReplay(source: BarSeries, settings: ReplaySettings): void {
  const { initialCapital, quantity, sourceIntervalMs, slippageRate, commissionPerOrder, commissionPerUnit } = settings;
  if (settings.quantityStep !== undefined && !isQuantityAligned(quantity, settings.quantityStep)) {
    throw new Error('Replay quantity must align to a finite positive quantity step');
  }
  if (![initialCapital, quantity].every(value => Number.isFinite(value) && value > 0)
    || !Number.isSafeInteger(sourceIntervalMs) || sourceIntervalMs <= 0
    || !Number.isFinite(slippageRate) || slippageRate < 0 || slippageRate >= 1
    || ![commissionPerOrder, commissionPerUnit].every(value => Number.isFinite(value) && value >= 0)) {
    throw new Error('Invalid replay capital, quantity, interval or execution costs');
  }
  if (!settings.sessions.length) throw new Error('Replay requires at least one session');
  let previousTime = -Infinity;
  const sessionIds = new Set<string>();
  for (const session of settings.sessions) {
    const times = [session.openTime, session.entryStartTime, session.entryCutoffTime, session.squareOffTime, session.closeTime];
    if (!session.sessionId || sessionIds.has(session.sessionId)
      || times.some(time => !Number.isSafeInteger(time) || time % sourceIntervalMs !== 0)
      || session.openTime < previousTime || session.openTime >= session.closeTime
      || session.entryStartTime < session.openTime || session.entryStartTime >= session.entryCutoffTime
      || session.entryCutoffTime > session.squareOffTime || session.squareOffTime >= session.closeTime) {
      throw new Error('Replay sessions must be ordered, unique and have aligned entry and liquidation times');
    }
    sessionIds.add(session.sessionId);
    previousTime = session.closeTime;
  }
  previousTime = -Infinity;
  let decisionSessionIndex = 0;
  for (const time of settings.decisionTimes) {
    if (!Number.isSafeInteger(time) || time % sourceIntervalMs !== 0 || time <= previousTime) {
      throw new Error('Replay decision times must be unique, increasing and source-interval aligned');
    }
    while (decisionSessionIndex < settings.sessions.length && time >= settings.sessions[decisionSessionIndex].closeTime) decisionSessionIndex++;
    const session = settings.sessions[decisionSessionIndex];
    if (!session || time <= session.openTime || time >= session.squareOffTime) {
      throw new Error('Replay decision times must be inside a supplied session before square-off');
    }
    previousTime = time;
  }
  previousTime = -Infinity;
  for (let index = 0; index < source.length; index++) {
    const bar = source.at(index)!;
    if (!Number.isSafeInteger(bar.timestamp) || bar.timestamp % sourceIntervalMs !== 0 || bar.timestamp <= previousTime
      || ![bar.open, bar.high, bar.low, bar.close, bar.volume].every(Number.isFinite)
      || bar.low <= 0 || bar.low > Math.min(bar.open, bar.close) || bar.high < Math.max(bar.open, bar.close)
      || bar.low > bar.high || bar.volume < 0) throw new Error(`Invalid replay source candle at index ${index}`);
    previousTime = bar.timestamp;
  }
}
