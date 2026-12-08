import { BarSeries, runReplay } from '@quantomate/core';
import { prepareCQSData } from '@quantomate/data';
import { CQSAflStrategy, CQS_AFL_VARIANT } from '@quantomate/library';
import { CQSDataSet, validateCQSDateRange } from './marketData';
import { calculateResearchMetrics } from './researchMetrics';
import { CQSBacktestParameters, resolveCQSAflOptions } from './aflParameters';

export interface CQSResearchSettings {
  readonly capital: number;
  readonly quantity: number;
  readonly slippageRate: number;
  readonly commissionPerOrder: number;
  readonly commissionPerUnit: number;
}

/** Common runner for imported datasets, chat scripts and the API; no network or DB writes here. */
export function runCQSBacktest(data: CQSDataSet, settings: CQSResearchSettings, parameters: CQSBacktestParameters = {}) {
  validateCQSDateRange(data.startDate, data.endDate);
  if (!data.provenance?.source || !data.provenance.symbol || !data.provenance.calendar || !data.provenance.retrievedAt) {
    throw new Error('CQS input requires source, symbol, calendar and retrieval-time provenance');
  }
  if (!Number.isFinite(settings.slippageRate) || settings.slippageRate <= 0) throw new Error('CQS research requires explicit nonzero adverse slippage');
  if (parameters.strategyVariant !== undefined && parameters.strategyVariant !== 'afl-presets') {
    throw new Error('CQS supports only the AFL Presets strategy');
  }
  const aflOptions = resolveCQSAflOptions(parameters);
  const prepared = prepareCQSData(data);
  const strategy = new CQSAflStrategy(prepared.snapshotAt, aflOptions);
  const sessions = prepared.sessions.map(({ sessionId, openTime, closeTime, entryStartTime, entryCutoffTime, squareOffTime }) =>
    ({ sessionId, openTime, closeTime, entryStartTime, entryCutoffTime, squareOffTime }));
  const replay = runReplay(new BarSeries([...data.minuteBars]), strategy, {
    protectiveStopMode: 'strategy-close',
    initialCapital: settings.capital, quantity: settings.quantity, sourceIntervalMs: 60_000,
    slippageRate: settings.slippageRate, commissionPerOrder: settings.commissionPerOrder,
    commissionPerUnit: settings.commissionPerUnit, sessions, decisionTimes: prepared.decisionTimes,
  });
  if (replay.status !== 'complete') throw new Error(`Incomplete CQS replay: ${replay.diagnostics.map(item => item.message).join('; ')}`);
  const start = sessions[0].openTime, end = sessions[sessions.length - 1].closeTime;
  const prices = data.minuteBars.filter(bar => bar.timestamp >= start && bar.timestamp < end);
  const fee = settings.commissionPerOrder + settings.commissionPerUnit * settings.quantity;
  if (prices[0].open * (1 + settings.slippageRate) * settings.quantity + fee > settings.capital) {
    throw new Error('Initial capital cannot fund the matched buy-and-hold benchmark at the chosen quantity');
  }
  const metrics = calculateResearchMetrics(replay.equity, settings.capital);
  const winning = replay.positions.filter(position => position.netProfit > 0);
  const losing = replay.positions.filter(position => position.netProfit < 0);
  const breakeven = replay.positions.length - winning.length - losing.length;
  const profit = winning.reduce((sum, position) => sum + position.netProfit, 0);
  const loss = -losing.reduce((sum, position) => sum + position.netProfit, 0);
  const benchmarkEntry = prices[0].open * (1 + settings.slippageRate);
  const benchmarkEquity = prices.map(bar => ({ timestamp: bar.timestamp + 60_000,
    value: settings.capital + (bar.close - benchmarkEntry) * settings.quantity - fee }));
  const benchmarkFinal = settings.capital + (prices[prices.length - 1].close * (1 - settings.slippageRate) - benchmarkEntry) * settings.quantity - 2 * fee;
  benchmarkEquity[benchmarkEquity.length - 1].value = benchmarkFinal;
  const group = (key: 'direction' | 'setup') => {
    const totals: Record<string, { trades: number; netProfit: number }> = {};
    for (const closed of replay.positions) {
      const label = key === 'direction' ? closed.position.direction : closed.position.data.setup;
      const total = totals[label] ?? { trades: 0, netProfit: 0 };
      total.trades++; total.netProfit += closed.netProfit; totals[label] = total;
    }
    return totals;
  };
  const trades = replay.fills.map(fill => ({
    type: fill.action, tradedValue: fill.price, date: new Date(fill.timestamp), short: fill.direction === 'short',
    exitReason: fill.reason === 'protective-stop' ? 'stop-loss' : 'strategy',
    reason: fill.reason, shares: fill.quantity, commission: fill.commission, slippage: fill.slippage,
    positionId: fill.positionId, timing: fill.timing,
  }));
  const stopLossExits = replay.positions.filter(position => position.exitReason === 'protective-stop').length;
  const intrabarExits = new Set(replay.fills.filter(fill => fill.action === 'exit' && fill.timing === 'intrabar').map(fill => fill.positionId));
  const exposureMs = replay.positions.reduce((sum, item) => sum + Math.max(0,
    item.exitTime + (intrabarExits.has(item.position.id) ? 60_000 : 0) - item.position.entryTime), 0);
  const observedMs = prices.length * 60_000;
  return {
    report: {
      currency: 'INR', initialCapital: settings.capital, finalCapital: replay.finalEquity, returns: replay.netProfit,
      returnsPercentage: replay.netProfit / settings.capital * 100,
      numberOfTrades: replay.positions.length, numberOfWinningTrades: winning.length,
      numberOfLosingTrades: losing.length, numberOfBreakevenTrades: breakeven,
      winningRate: replay.positions.length ? winning.length / replay.positions.length : 0,
      profit, loss, profitFactor: loss ? profit / loss : null,
      stopLossExits, takeProfitExits: 0, strategyExits: replay.positions.length - stopLossExits,
      totalCommissions: replay.totalCommissions, totalSlippage: replay.totalSlippage, trades,
      ...metrics,
    },
    chartData: {
      prices: prices.map(bar => ({ date: new Date(bar.timestamp), open: bar.open, high: bar.high, low: bar.low, close: bar.close, volume: bar.volume })),
      equity: replay.equity.map(item => ({ date: new Date(item.timestamp), value: item.value })),
      trades: trades.map(trade => ({ date: trade.date, type: trade.type, price: trade.tradedValue, exitReason: trade.exitReason })),
    },
    research: {
      variant: CQS_AFL_VARIANT,
      strategyVariant: 'afl-presets' as const,
      macroPolicy: data.macroPolicy ?? { basis: 'baseline-mixed' },
      macroAvailability: data.macroPolicy?.basis === 'provider-daily'
        ? 'Completed provider daily candles at the next calendar-confirmed trading-session open; weekly candles after week end and all constituent publication times'
        : 'Reconstructed daily candles at session close; completed weeks at next Monday 00:00 IST',
      executionPolicy: replay.executionPolicy, instrumentModel: 'NIFTY underlying-point simulation; no option premiums or futures margin',
      provenance: data.provenance, parameters,
      aflOptions,
      dailyReconciliation: prepared.dailyReconciliation,
      dailyPriceBasis: data.macroPolicy?.basis === 'provider-daily'
        ? 'Provider daily OHLC for all D/W history; minute-derived prices used only for Q/T/H and execution'
        : 'Reconstructed from complete minutes where available; provider daily history for older warmup',
      coverage: { firstSession: sessions[0].sessionId, lastSession: sessions[sessions.length - 1].sessionId, sessions: sessions.length, minuteBars: prices.length },
      netPointsPerUnit: replay.netProfit / settings.quantity, exposurePercent: observedMs ? exposureMs / observedMs * 100 : 0,
      exposureConvention: 'Minutes with any exposure; intrabar stop fills include their source minute',
      byDirection: group('direction'), bySetup: group('setup'),
      benchmark: { name: 'NIFTY buy-and-hold point model; same quantity and friction', netProfit: benchmarkFinal - settings.capital,
        returnsPercentage: (benchmarkFinal - settings.capital) / settings.capital * 100,
        ...calculateResearchMetrics(benchmarkEquity, settings.capital) },
      costSensitivity: [1, 2].filter(factor => settings.slippageRate * factor < 1).map(factor => {
        const stress = factor === 1 ? replay : runReplay(new BarSeries([...data.minuteBars]), strategy, {
          ...replay.settings, slippageRate: settings.slippageRate * factor,
          commissionPerOrder: settings.commissionPerOrder * factor, commissionPerUnit: settings.commissionPerUnit * factor,
        });
        return { frictionMultiplier: factor, netProfit: stress.netProfit, trades: stress.positions.length,
          commissions: stress.totalCommissions, slippage: stress.totalSlippage };
      }),
      replay,
    },
  };
}
