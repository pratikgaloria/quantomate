import { IBroker } from '../broker';
import { ExecutorConfig, ExecutorCallbacks } from '../executor';

export async function calculateOrderQty(
  broker: IBroker,
  config: ExecutorConfig,
  callbacks: ExecutorCallbacks,
  orderSymbol: string,
  currentPrice: number,
  accountBalance: number
): Promise<{ qty: number; requiredCapital: number }> {
  const { SessionManager } = await import('../session/SessionManager');
  const sessionManager = SessionManager.getInstance();
  const isPaper = sessionManager.tradingMode === 'paper';
  const sessionId = config.allocationSessionId;
  const isSessionPaper = sessionId ? sessionManager.providerMap.get(sessionId) === 'paper' : false;
  const isPaperMode = isPaper || isSessionPaper;

  const defaultRatio = config.tradeOptions ? 0.05 : 0.95;
  let allocation = config.allocationRatio ?? defaultRatio;

  if (isPaperMode) {
    // During paper trading, cap the allocation at 10% (0.10) for standard assets and 2% (0.02) for options derivatives
    allocation = config.allocationRatio 
      ? Math.min(config.allocationRatio, 0.10) 
      : (config.tradeOptions ? 0.02 : 0.10);
  }
  
  let targetCapital = accountBalance;
  if (sessionId && callbacks.getVirtualCash) {
    targetCapital = callbacks.getVirtualCash(sessionId);
  }

  const tradeCapital = Math.max(0, Math.min(targetCapital * allocation, accountBalance));

  let tradePrice = currentPrice;
  if (config.tradeOptions && 'lastPrices' in (broker as any)) {
    tradePrice = (broker as any).lastPrices?.get(orderSymbol) || 100;
  }

  let qty = Math.floor(tradeCapital / tradePrice);
  if (qty <= 0 && targetCapital >= tradePrice) {
    qty = 1;
  }
  
  const requiredCapital = qty * tradePrice;

  return { qty, requiredCapital };
}
