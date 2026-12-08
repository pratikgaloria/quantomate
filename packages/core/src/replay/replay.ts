import { BarSeries } from '../barSeries';
import { ReplayLedger } from './ledger';
import { copyReplayValue, createReplayMarketView } from './marketView';
import { ReplayExecution } from './orderExecution';
import { ReplayReport, ReplaySettings, ReplayStrategy } from './types';
import { validateReplay } from './validation';

/**
 * Chronological execution with a strategy-independent clock and cash ledger.
 * Source candles are start-stamped; decisions occur only after their completion.
 */
export function runReplay<T>(source: BarSeries, strategy: ReplayStrategy<T>, requestedSettings: ReplaySettings): ReplayReport<T> {
  const settings = copyReplayValue(requestedSettings);
  validateReplay(source, settings);
  const ledger = new ReplayLedger<T>(settings);
  const execution = new ReplayExecution(ledger, settings);
  const decisions = new Set(settings.decisionTimes);
  const equity: Array<{ timestamp: number; value: number }> = [];
  let sourceIndex = 0;
  let lastPrice = 0;
  let complete = true;

  for (const session of settings.sessions) {
    let expectedTimestamp = session.openTime;
    while (sourceIndex < source.length && source.at(sourceIndex)!.timestamp < session.openTime) sourceIndex++;
    if (ledger.position) {
      execution.diagnostic(session.openTime, 'overnight-exposure', 'Previous session ended with unliquidated exposure');
      complete = false;
    }
    while (sourceIndex < source.length) {
      const bar = source.at(sourceIndex)!;
      if (bar.timestamp >= session.closeTime) break;
      if (bar.timestamp !== expectedTimestamp) {
        execution.diagnostic(expectedTimestamp, 'missing-source', `Missing source range [${expectedTimestamp}, ${bar.timestamp})`);
        execution.cancelPending(bar.timestamp, 'noncontiguous-source');
        complete = false;
      }
      execution.openBar(bar, session);
      execution.protect(bar);
      const asOf = bar.timestamp + settings.sourceIntervalMs;
      lastPrice = bar.close;
      equity.push({ timestamp: asOf, value: ledger.equity(lastPrice) });
      if (decisions.has(asOf) && asOf < session.squareOffTime) {
        const decision = strategy.evaluate(Object.freeze({
          asOf, market: createReplayMarketView(source, sourceIndex + 1),
          position: ledger.position, equity: ledger.equity(lastPrice),
        }));
        execution.decide(decision, asOf, lastPrice, session);
      }
      expectedTimestamp = asOf;
      sourceIndex++;
    }
    if (expectedTimestamp < session.closeTime) {
      execution.diagnostic(expectedTimestamp, 'missing-source', `Missing source range [${expectedTimestamp}, ${session.closeTime})`);
      complete = false;
    }
    execution.cancelPending(session.closeTime, 'session-ended-without-fill');
  }
  if (ledger.position) {
    execution.diagnostic(source.length ? source.at(Math.max(0, sourceIndex - 1))!.timestamp : 0,
      'open-exposure', 'Sample ended with an open position; no last-close liquidation was fabricated');
    complete = false;
  }
  const totalCommissions = ledger.fills.reduce((sum, fill) => sum + fill.commission, 0);
  const totalSlippage = ledger.fills.reduce((sum, fill) => sum + fill.slippage, 0);
  const finalEquity = lastPrice ? ledger.equity(lastPrice) : settings.initialCapital;
  return {
    executionPolicy: settings.protectiveStopMode === 'strategy-close' ? 'next-open-strategy-close-stop'
      : settings.quantityStep === undefined ? 'next-open-protective-stop-v1' : 'next-open-protective-stop-partials-v2',
    strategy: strategy.name, settings,
    status: complete ? 'complete' : 'incomplete', initialCapital: settings.initialCapital,
    finalCash: ledger.finalCash, finalEquity, netProfit: finalEquity - settings.initialCapital,
    totalCommissions, totalSlippage, openPosition: ledger.position,
    positions: ledger.positions, fills: ledger.fills, orders: execution.orders, equity,
    diagnostics: execution.diagnostics,
  };
}
