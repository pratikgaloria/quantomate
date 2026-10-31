import { AVAILABLE_STRATEGIES } from './availableStrategies';
import { Button } from '../../components/atoms';

interface StrategyCardProps {
  strat: {
    id: string;
    name: string;
    baseType: string;
    interval: string;
    botCount: number;
    totalPL: number;
    parameters: Record<string, any>;
  };
  handleOpenEdit: (strat: any) => void;
  handleDelete: (id: string, name: string) => void;
}

export function StrategyCard({ strat, handleOpenEdit, handleDelete }: StrategyCardProps) {
  const oldBaseTypesMap: Record<string, string> = {
    PivotTrendOption: 'Pivot Trend (Option)',
    VwapRvolOption: 'VWAP + RVOL Option',
    VsaClimacticOption: 'VSA Climactic Option',
    WeeklyAvwapOption: 'Weekly AVWAP Option',
    ChandelierTrendOption: 'Chandelier Trend Option',
    IndexOptionMomentum: 'Index Option Momentum',
    IndexOptionRsiReversion: 'Index Option RSI Reversion'
  };
  const baseName = AVAILABLE_STRATEGIES[strat.baseType]?.name || oldBaseTypesMap[strat.baseType] || strat.baseType;
  const isOption = strat.parameters?.tradeOptions === true ||
                   strat.baseType.includes('Option') ||
                   strat.baseType === 'LongStraddle' ||
                   strat.baseType === 'LongStrangle';

  return (
    <div className="strategy-item-card">
      <div className="strategy-card-main">
        <div className="strategy-header">
          <span className="strategy-name">{strat.name}</span>
          <div className="strategy-badges flex items-center gap-1">
            {isOption && <span className="option-badge">Option</span>}
            <span className="timeframe-badge">{strat.interval}</span>
          </div>
        </div>
        <div className="strategy-meta">Base: <span className="base-type">{baseName}</span></div>
        <div className="strategy-params">
          {Object.entries(strat.parameters || {}).map(([k, v]) => `${k}: ${v}`).join('\n')}
        </div>
      </div>
      <div className="strategy-stats">
        <div className="stat-box">
          <div className="label">Bots Count</div>
          <div className="value">{strat.botCount}</div>
        </div>
        <div className="stat-box">
          <div className="label">Total P/L</div>
          <div className={`value ${strat.totalPL >= 0 ? 'positive' : 'negative'}`}>
            {strat.totalPL >= 0 ? '+' : ''}₹{strat.totalPL.toFixed(2)}
          </div>
        </div>
      </div>
      <div className="strategy-actions">
        <Button variant="outline" size="sm" onClick={() => handleOpenEdit(strat)}>
          <i className="la la-edit" /> Edit
        </Button>
        <Button variant="outline" className="btn-delete" size="sm" onClick={() => handleDelete(strat.id, strat.name)}>
          <i className="la la-trash" /> Delete
        </Button>
      </div>
    </div>
  );
}
