export interface BacktestFill {
  type: 'entry' | 'exit';
  tradedValue: number;
  date: string;
  short?: boolean;
  exitReason?: string;
  reason?: string;
  shares?: number;
  commission?: number;
  positionId?: string;
}

/** One entry and its exit legs form one completed position, with actual quantities and all fees. */
export function buildBacktestPositions(trades: readonly BacktestFill[], initialCapital = 10_000) {
  let capital = initialCapital;
  const positions = [];
  let active: { entry: BacktestFill; quantity: number; remaining: number; gross: number; fees: number;
    exits: BacktestFill[]; exitValue: number } | undefined;
  for (const fill of trades) {
    if (fill.type === 'entry') {
      const quantity = fill.shares ?? 1;
      if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('Invalid entry quantity');
      if (active) throw new Error('Position entry overlaps unclosed quantity');
      active = { entry: fill, quantity, remaining: quantity, gross: 0, fees: fill.commission ?? 0, exits: [], exitValue: 0 };
      continue;
    }
    if (!active) continue;
    const { entry, quantity } = active;
    if (entry.positionId && fill.positionId && entry.positionId !== fill.positionId) throw new Error('Exit belongs to another position');
    const exited = fill.shares ?? active.remaining;
    if (!Number.isFinite(exited) || exited <= 0 || exited > active.remaining + 1e-9) throw new Error('Invalid exit quantity');
    active.gross += (fill.tradedValue - entry.tradedValue) * exited * (entry.short ? -1 : 1);
    active.fees += fill.commission ?? 0;
    active.exitValue += fill.tradedValue * exited;
    active.remaining -= exited;
    active.exits.push(fill);
    if (active.remaining > 1e-9) continue;
    const profitLoss = active.gross - active.fees;
    capital += profitLoss;
    positions.push({ id: 100 + positions.length, entryDate: entry.date, exitDate: fill.date,
      entryPrice: entry.tradedValue, exitPrice: active.exitValue / quantity, finalExitPrice: fill.tradedValue,
      isShort: !!entry.short, quantity, exitLegs: active.exits,
      exitReason: fill.exitReason ?? 'strategy', profitLoss,
      profitLossPercent: entry.tradedValue * quantity > 0 ? profitLoss / (entry.tradedValue * quantity) * 100 : 0,
      cumulativeValue: capital });
    active = undefined;
  }
  return positions;
}

export function formatBacktestAmount(value: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}
