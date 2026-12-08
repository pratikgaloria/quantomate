import { formatBacktestAmount } from '../../utils/backtestPositions';

interface BacktestMetricsProps {
  result: any;
}

export function BacktestMetrics({ result }: BacktestMetricsProps) {
  const r = result.report;
  const isPos = r.returns >= 0;

  const money = (value: number) => formatBacktestAmount(value, r.currency);
  const formattedWin = money(r.profit);
  const formattedLoss = money(-r.loss);

  return (
    <div className="metrics-grid">
      <div className="metric-card">
        <span className="metric-label">Returns (%)</span>
        <div className="metric-row">
          <span className={`metric-value ${isPos ? 'positive' : 'negative'}`}>
            {r.returnsPercentage.toFixed(2)}%
          </span>
          <span className="metric-detail">
            {isPos ? '+' : ''}{money(r.returns)}
          </span>
        </div>
      </div>

      <div className="metric-card">
        <span className="metric-label">Win / Loss Contribution</span>
        <div className="metric-row">
          <span className="metric-value positive text-sm font-semibold" style={{ fontSize: '1.2rem' }}>
            {formattedWin}
          </span>
          <span className="metric-detail negative font-semibold" style={{ fontSize: '0.9rem', color: 'var(--color-loss)' }}>
            {formattedLoss}
          </span>
        </div>
      </div>

      <div className="metric-card">
        <span className="metric-label">Capital (Req / End)</span>
        <div className="metric-row">
          <span className="metric-value">
            {money(r.initialCapital)}
          </span>
          <span className="metric-detail">
            / {money(r.finalCapital)}
          </span>
        </div>
      </div>

      <div className="metric-card">
        <span className="metric-label">Other Costs</span>
        <div className="metric-row">
          <span className="metric-value">
            {money(r.totalCommissions + r.totalSlippage)}
          </span>
          <span className="metric-detail">
            Comm: {money(r.totalCommissions)} | Slip: {money(r.totalSlippage)}
          </span>
        </div>
      </div>

      <div className="metric-card">
        <span className="metric-label">Trades Count</span>
        <div className="metric-row">
          <span className="metric-value">
            {r.numberOfTrades}
          </span>
          <span className="metric-detail">
            Win: {r.numberOfWinningTrades} | Loss: {r.numberOfLosingTrades}
          </span>
        </div>
      </div>

      <div className="metric-card">
        <span className="metric-label">Win Rate</span>
        <div className="metric-row">
          <span className="metric-value">
            {isNaN(r.winningRate) ? '0.00' : (r.winningRate * 100).toFixed(2)}%
          </span>
        </div>
      </div>

      <div className="metric-card">
        <span className="metric-label">Exits (SL / TP / Strat)</span>
        <div className="metric-row">
          <span className="metric-value">
            {r.stopLossExits} / {r.takeProfitExits} / {r.strategyExits}
          </span>
        </div>
      </div>

      <div className="metric-card">
        <span className="metric-label">Sharpe Ratio</span>
        <div className="metric-row">
          <span className="metric-value">
            {Number.isFinite(r.sharpeRatio) ? r.sharpeRatio.toFixed(2) : 'N/A'}
          </span>
        </div>
      </div>
    </div>
  );
}
