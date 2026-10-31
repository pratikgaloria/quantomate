import { getMarketForSymbol, getCurrencySymbol, calculateBotPL, getBotPositions, getBotOrders, formatPrice } from '../utils/tradingHelpers';

interface BotTabsProps {
  bots: any[];
  orders: any[];
  positions: any[];
  activeBotId: string | null;
  onSelectBot: (id: string) => void;
  onCreateBot: () => void;
  prices?: Record<string, number | null>;
  priceHistory?: Record<string, number[]>;
}

function MiniSparkline({ history }: { history?: number[] }) {
  if (!history || history.length < 2) return null;
  const min = Math.min(...history);
  const max = Math.max(...history);
  const range = max - min === 0 ? 1 : max - min;
  const width = 60;
  const height = 16;
  const points = history.map((val, index) => {
    const x = (index / (history.length - 1)) * width;
    const y = height - ((val - min) / range) * height;
    return `${x},${y}`;
  }).join(' ');

  const isUp = history[history.length - 1] >= history[0];
  const strokeColor = isUp ? '#10b981' : '#ef4444';

  return (
    <svg width={width} height={height} className="mini-sparkline-svg">
      <polyline
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.2"
        points={points}
      />
    </svg>
  );
}

export function BotTabs({
  bots,
  orders,
  positions,
  activeBotId,
  onSelectBot,
  onCreateBot,
  prices = {},
  priceHistory = {}
}: BotTabsProps) {
  return (
    <div className="bot-sidebar-panel">
      <div className="bot-sidebar-header">
        <h3 className="bot-sidebar-title">Trading Bots</h3>
        <button className="btn-add-bot" onClick={onCreateBot} title="Configure new bot">
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
          <span>Add Bot</span>
        </button>
      </div>

      <div className="bot-sidebar-list">
        {bots.length === 0 ? (
          <div className="empty-sidebar-state">
            <span className="empty-icon">🤖</span>
            <span>No active bots</span>
          </div>
        ) : (
          bots.map(bot => {
            const isActive = activeBotId === bot.id;
            const pl = calculateBotPL(bot, orders, positions);
            const openPos = getBotPositions(bot, positions);
            const filledOrders = getBotOrders(bot, orders).filter(o => o.status?.toLowerCase() === 'filled');
            const market = getMarketForSymbol(bot.symbol);
            const sym = getCurrencySymbol(market);
            
            const ltp = prices[bot.symbol];
            const history = priceHistory[bot.symbol];

            return (
              <div
                key={bot.id}
                className={`bot-sidebar-item ${isActive ? 'active' : ''}`}
                onClick={() => onSelectBot(bot.id)}
              >
                <div className="bot-item-row header-row">
                  <div className="name-area">
                    <span className={`bot-item-status-dot ${bot.active ? 'running' : 'stopped'}`} />
                    <span className="bot-item-name" title={bot.name}>{bot.name}</span>
                  </div>
                  <span className={`bot-item-pl ${pl.totalPL >= 0 ? 'positive' : 'negative'}`}>
                    {pl.totalPL >= 0 ? '+' : ''}{sym}{pl.totalPL.toFixed(2)}
                  </span>
                </div>

                <div className="bot-item-row meta-row">
                  <span className="bot-item-desc">
                    {bot.customStrategy?.name || bot.strategy || '-'} • {bot.symbol}
                  </span>
                  <span className="bot-item-interval">{bot.customStrategy?.interval || bot.interval || '1m'}</span>
                </div>

                <div className="bot-item-row stats-row">
                  <span className="bot-item-counts">
                    Pos: <strong className={openPos.length > 0 ? 'active-pos' : ''}>{openPos.length}</strong> • Trades: <strong>{filledOrders.length}</strong>
                  </span>
                  
                  {ltp !== undefined && ltp !== null && (
                    <div className="bot-item-price-area">
                      <MiniSparkline history={history} />
                      <span className="price-label">{formatPrice(bot.symbol, ltp)}</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

