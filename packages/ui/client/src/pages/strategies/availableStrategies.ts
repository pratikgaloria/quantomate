const num = (name: string, label: string, def: number) => ({ name, label, description: label, type: 'number', default: def });
const sel = (name: string, label: string, options: string[], def: string) => ({ name, label, description: label, type: 'select', options, default: def });
const bool = (name: string, label: string, def: boolean) => ({ name, label, description: label, type: 'boolean', default: def });

export const AVAILABLE_STRATEGIES: Record<string, any> = {
  GoldenCross: {
    name: 'Golden Cross',
    defaultParams: { fastPeriod: 50, slowPeriod: 200, direction: 'long', tradeOptions: false },
    paramSchema: [
      num('fastPeriod', 'Fast SMA Period', 50),
      num('slowPeriod', 'Slow SMA Period', 200),
      sel('direction', 'Trading Direction', ['long', 'short', 'both'], 'long'),
      bool('tradeOptions', 'Execute over derivatives', false)
    ]
  },
  RSIMeanReversion: {
    name: 'RSI Mean Reversion',
    defaultParams: { rsiPeriod: 14, oversoldThreshold: 30, overboughtThreshold: 70, useTrendFilter: false, smaPeriod: 50, direction: 'long', tradeOptions: false },
    paramSchema: [
      num('rsiPeriod', 'RSI Period', 14),
      num('oversoldThreshold', 'Oversold Threshold', 30),
      num('overboughtThreshold', 'Overbought Threshold', 70),
      bool('useTrendFilter', 'Use Trend Filter', false),
      num('smaPeriod', 'SMA Trend Period', 50),
      sel('direction', 'Trading Direction', ['long', 'short', 'both'], 'long'),
      bool('tradeOptions', 'Execute over derivatives', false)
    ]
  },
  BollingerBands: {
    name: 'Bollinger Bands',
    defaultParams: { period: 20, multiplier: 2.0, direction: 'long', tradeOptions: false },
    paramSchema: [
      num('period', 'BB Period', 20),
      num('multiplier', 'Std Dev Multiplier', 2.0),
      sel('direction', 'Trading Direction', ['long', 'short', 'both'], 'long'),
      bool('tradeOptions', 'Execute over derivatives', false)
    ]
  },
  Macd: {
    name: 'MACD',
    defaultParams: { signalPeriod: 9, direction: 'long', tradeOptions: false },
    paramSchema: [
      num('signalPeriod', 'Signal Smoothing Period', 9),
      sel('direction', 'Trading Direction', ['long', 'short', 'both'], 'long'),
      bool('tradeOptions', 'Execute over derivatives', false)
    ]
  },
  PivotTrend: {
    name: 'Pivot Trend',
    defaultParams: {
      direction: 'both',
      useTrendFilter: false,
      trendFilterInterval: '1d',
      stopLossType: 'none',
      atrPeriod: 14,
      stopLossMultiplier: 2.0,
      continuousTrend: false,
      tradeOptions: false
    },
    paramSchema: [
      sel('direction', 'Direction', ['both', 'long', 'short'], 'both'),
      bool('useTrendFilter', 'Use Trend Filter', false),
      sel('trendFilterInterval', 'Trend Filter Interval', ['1d', '1wk'], '1d'),
      sel('stopLossType', 'Stop Loss Type', ['none', 'fixed-atr', 'trailing-atr', 'pivot'], 'none'),
      num('atrPeriod', 'ATR Period', 14),
      num('stopLossMultiplier', 'Stop Loss Multiplier', 2.0),
      bool('continuousTrend', 'Continuous Trend (Ignore Neutral)', false),
      bool('tradeOptions', 'Execute over derivatives', false)
    ]
  },
  StrongPullback: {
    name: 'Strong Pullback',
    defaultParams: {
      emaPeriod: 20,
      dailyEmaPeriod: 50,
      atrPeriod: 14,
      atrMultiplier: 1.0,
      rvolThreshold: 1.2,
      vwapDistanceAtrRatio: 0.5,
      tp1_R: 1.0,
      tp2_R: 2.0,
      tp1_pct: 50,
      direction: 'both',
      commission: 0,
      slippage: 0,
      tradeOptions: false
    },
    paramSchema: [
      num('emaPeriod', 'Intraday EMA Period', 20),
      num('dailyEmaPeriod', 'Daily EMA Period', 50),
      num('atrPeriod', 'ATR Period', 14),
      num('atrMultiplier', 'Stop ATR Multiplier', 1.0),
      num('rvolThreshold', 'RVOL Threshold', 1.2),
      num('vwapDistanceAtrRatio', 'Max Distance from VWAP (ATR)', 0.5),
      num('tp1_R', 'Take Profit 1 (R)', 1.0),
      num('tp2_R', 'Take Profit 2 (R)', 2.0),
      num('tp1_pct', 'TP1 exit percentage', 50),
      sel('direction', 'Trading Direction', ['long', 'short', 'both'], 'both'),
      num('commission', 'Commission per share', 0),
      num('slippage', 'Slippage rate', 0),
      bool('tradeOptions', 'Execute over derivatives', false)
    ]
  },
  BearPutSpread: {
    name: 'Bear Put Spread',
    defaultParams: { fastPeriod: 9, slowPeriod: 20, rsiPeriod: 14, rsiOversold: 35, useRsiExit: true, strikeOffset: 2, tradeOptions: true },
    paramSchema: [
      num('fastPeriod', 'Fast EMA Period', 9),
      num('slowPeriod', 'Slow EMA Period', 20),
      num('rsiPeriod', 'RSI Period', 14),
      num('rsiOversold', 'RSI oversold exit threshold', 35),
      bool('useRsiExit', 'Use RSI oversold exit', true),
      num('strikeOffset', 'Strike offset count', 2),
      bool('tradeOptions', 'Execute over derivatives', true)
    ]
  },
  IndexMomentum: { name: 'Index Momentum', defaultParams: { fastPeriod: 9, slowPeriod: 20, source: 'close', tradeOptions: false }, paramSchema: [num('fastPeriod', 'Fast Period', 9), num('slowPeriod', 'Slow Period', 20), sel('source', 'Source Candle Value', ['close', 'open', 'high', 'low'], 'close'), bool('tradeOptions', 'Execute over derivatives', false)] },
  IndexRsiReversion: { name: 'Index RSI Reversion', defaultParams: { rsiPeriod: 14, oversoldThreshold: 30, overboughtThreshold: 70, source: 'close', tradeOptions: false }, paramSchema: [num('rsiPeriod', 'RSI Period', 14), num('oversoldThreshold', 'Oversold Threshold', 30), num('overboughtThreshold', 'Overbought Threshold', 70), sel('source', 'Source Candle Value', ['close', 'open', 'high', 'low'], 'close'), bool('tradeOptions', 'Execute over derivatives', false)] },
  VwapRvol: { name: 'VWAP + RVOL', defaultParams: { rvolThreshold: 2.0, source: 'close', tradeOptions: false }, paramSchema: [num('rvolThreshold', 'RVOL Threshold', 2.0), sel('source', 'Source Candle Value', ['close', 'open', 'high', 'low'], 'close'), bool('tradeOptions', 'Execute over derivatives', false)] },
  VsaClimactic: { name: 'VSA Climactic', defaultParams: { bbPeriod: 20, bbStdDev: 2.0, rvolThreshold: 2.0, bodyMultiplier: 0.8, source: 'close', tradeOptions: false }, paramSchema: [num('bbPeriod', 'BB Period', 20), num('bbStdDev', 'BB Std Dev', 2.0), num('rvolThreshold', 'RVOL Threshold', 2.0), num('bodyMultiplier', 'Body Multiplier', 0.8), sel('source', 'Source Candle Value', ['close', 'open', 'high', 'low'], 'close'), bool('tradeOptions', 'Execute over derivatives', false)] },
  WeeklyAvwap: { name: 'Weekly AVWAP', defaultParams: { volumeSmaPeriod: 20, tradeOptions: false }, paramSchema: [num('volumeSmaPeriod', 'Volume SMA Period', 20), bool('tradeOptions', 'Execute over derivatives', false)] },
  ChandelierTrend: { name: 'Chandelier Trend', defaultParams: { period: 22, multiplier: 3.0, rvolThreshold: 2.0, tradeOptions: false }, paramSchema: [num('period', 'Chandelier Period', 22), num('multiplier', 'Chandelier Multiplier', 3.0), num('rvolThreshold', 'RVOL Threshold', 2.0), bool('tradeOptions', 'Execute over derivatives', false)] },
  LongStraddle: { name: 'Long Straddle', defaultParams: { rsiPeriod: 14, lowerThreshold: 35, upperThreshold: 65, tradeOptions: true }, paramSchema: [num('rsiPeriod', 'RSI Period', 14), num('lowerThreshold', 'Lower RSI breakout limit', 35), num('upperThreshold', 'Upper RSI breakout limit', 65), bool('tradeOptions', 'Execute over derivatives', true)] },
  LongStrangle: { name: 'Long Strangle', defaultParams: { rsiPeriod: 14, lowerThreshold: 35, upperThreshold: 65, strikeOffset: 2, tradeOptions: true }, paramSchema: [num('rsiPeriod', 'RSI Period', 14), num('lowerThreshold', 'Lower RSI breakout limit', 35), num('upperThreshold', 'Upper RSI breakout limit', 65), num('strikeOffset', 'Strike offset count', 2), bool('tradeOptions', 'Execute over derivatives', true)] }
};

export const TIMEFRAME_INTERVALS = ['1m', '3m', '5m', '15m', '30m', '1h', '1d'];

export function getStrategyParamsSchema(strategyId: string): any[] {
  if (!strategyId) return [];
  // Normalize strategyId from kebab-case (e.g. pivot-trend) to PascalCase
  const key = strategyId
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');

  // Map special keys to their AVAILABLE_STRATEGIES counterparts
  let mappedKey = key;
  if (key === 'IndexMomentum') mappedKey = 'IndexMomentum';
  if (key === 'IndexRsiReversion') mappedKey = 'IndexRsiReversion';
  if (key === 'VwapRvol') mappedKey = 'VwapRvol';
  if (key === 'VsaClimactic') mappedKey = 'VsaClimactic';
  if (key === 'WeeklyAvwap') mappedKey = 'WeeklyAvwap';
  if (key === 'ChandelierTrend') mappedKey = 'ChandelierTrend';
  if (key === 'BearPutSpread') mappedKey = 'BearPutSpread';
  if (key === 'BollingerBands') mappedKey = 'BollingerBands';
  if (key === 'Macd') mappedKey = 'Macd';
  if (key === 'StrongPullback') mappedKey = 'StrongPullback';

  const config = AVAILABLE_STRATEGIES[mappedKey];
  return config ? config.paramSchema : [];
}
