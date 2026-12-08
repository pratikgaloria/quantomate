import { ReplayClosedPosition, ReplayReport } from '@quantomate/core';

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

/** Descriptive statistics over the positions actually taken, without rerunning a filtered strategy. */
export function summarizeReplayTrades<T>(replay: ReplayReport<T>, setupOf: (data: Readonly<T>) => string,
  sessionDate: (timestamp: number) => string) {
  const slippageByPosition = new Map<string, number>();
  for (const fill of replay.fills) slippageByPosition.set(fill.positionId,
    (slippageByPosition.get(fill.positionId) ?? 0) + fill.slippage);
  const summarize = (positions: readonly ReplayClosedPosition<T>[]) => {
    const winners = positions.filter(trade => trade.netProfit > 0);
    const losers = positions.filter(trade => trade.netProfit < 0);
    const netProfit = sum(positions.map(trade => trade.netProfit));
    const commissions = sum(positions.map(trade => trade.commission));
    const slippage = sum(positions.map(trade => slippageByPosition.get(trade.position.id) ?? 0));
    const gains = sum(winners.map(trade => trade.netProfit));
    const losses = -sum(losers.map(trade => trade.netProfit));
    return {
      trades: positions.length, winners: winners.length, losers: losers.length,
      netProfit, meanNetProfit: positions.length ? netProfit / positions.length : null,
      winRate: positions.length ? winners.length / positions.length : null,
      meanWinner: winners.length ? gains / winners.length : null,
      meanLoser: losers.length ? -losses / losers.length : null,
      profitFactor: losses ? gains / losses : null, commissions, slippage,
      // Accounting decomposition of these same fills; removing costs would change other trades.
      referencePriceProfit: netProfit + commissions + slippage,
      meanHoldingMinutes: positions.length ? sum(positions.map(trade =>
        (trade.exitTime - trade.position.entryTime) / 60_000)) / positions.length : null,
    };
  };
  const grouped = (keyOf: (trade: ReplayClosedPosition<T>) => string) => {
    const groups = new Map<string, ReplayClosedPosition<T>[]>();
    for (const trade of replay.positions) {
      const key = keyOf(trade), group = groups.get(key) ?? [];
      group.push(trade); groups.set(key, group);
    }
    return Object.fromEntries([...groups].sort(([a], [b]) => a.localeCompare(b))
      .map(([key, positions]) => [key, summarize(positions)]));
  };
  let consecutiveLosses = 0, longestLosingStreak = 0;
  const rapidRepeatIds: string[] = [];
  for (let index = 0; index < replay.positions.length; index++) {
    const current = replay.positions[index], previous = replay.positions[index - 1];
    consecutiveLosses = current.netProfit < 0 ? consecutiveLosses + 1 : 0;
    longestLosingStreak = Math.max(longestLosingStreak, consecutiveLosses);
    if (previous && sessionDate(previous.exitTime) === sessionDate(current.position.entryTime)
      && previous.position.direction === current.position.direction
      && setupOf(previous.position.data) === setupOf(current.position.data)
      && current.position.entryTime - previous.exitTime <= 10 * 60_000) rapidRepeatIds.push(current.position.id);
  }
  return {
    overall: summarize(replay.positions),
    byMonth: grouped(trade => sessionDate(trade.position.entryTime).slice(0, 7)),
    bySetup: grouped(trade => setupOf(trade.position.data)),
    byExit: grouped(trade => trade.exitReason),
    byDirection: grouped(trade => trade.position.direction), longestLosingStreak,
    rapidRepeats: { definition: 'Same setup and direction within ten minutes of the previous exit, in the same exchange session',
      positionIds: rapidRepeatIds, ...summarize(replay.positions.filter(trade => rapidRepeatIds.includes(trade.position.id))) },
    conventions: [
      'Groups describe the frozen mixed-strategy ledger; isolated or disabled setups require a new replay.',
      'Reference-price profit adds back recorded costs on the same fills; it is not a zero-cost backtest.',
      'Holding minutes use source-bar opening timestamps; the exact intrabar stop time is unknown.',
    ],
  };
}
