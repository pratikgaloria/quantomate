export interface EquityObservation { readonly timestamp: number; readonly value: number; }

/** Uses exchange-date daily marked equity, with zero daily target/risk-free rate. */
export function calculateResearchMetrics(equity: readonly EquityObservation[], initialCapital: number) {
  let peak = initialCapital, maxDrawdownPercent = 0, peakTime = equity[0]?.timestamp ?? 0;
  let maxDrawdownDurationDays = 0;
  const daily = new Map<string, number>();
  for (const item of equity) {
    if (item.value >= peak) { peak = item.value; peakTime = item.timestamp; }
    else maxDrawdownDurationDays = Math.max(maxDrawdownDurationDays, (item.timestamp - peakTime) / 86_400_000);
    maxDrawdownPercent = Math.max(maxDrawdownPercent, (peak - item.value) / peak * 100);
    const date = new Date(item.timestamp + 330 * 60_000).toISOString().slice(0, 10);
    daily.set(date, item.value);
  }
  let prior = initialCapital;
  const dailyReturns = [...daily.values()].map(value => { const result = (value - prior) / prior; prior = value; return result; });
  const mean = dailyReturns.length ? dailyReturns.reduce((sum, value) => sum + value, 0) / dailyReturns.length : 0;
  const variance = dailyReturns.length > 1 ? dailyReturns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (dailyReturns.length - 1) : 0;
  const downside = dailyReturns.length ? dailyReturns.reduce((sum, value) => sum + Math.min(0, value) ** 2, 0) / dailyReturns.length : 0;
  return { maxDrawdownPercent, maxDrawdownDurationDays, dailyObservations: dailyReturns.length,
    sharpeRatio: dailyReturns.length > 1 && variance > 0 ? mean / Math.sqrt(variance) * Math.sqrt(252) : null,
    sortinoRatio: dailyReturns.length > 1 && downside > 0 ? mean / Math.sqrt(downside) * Math.sqrt(252) : null };
}
