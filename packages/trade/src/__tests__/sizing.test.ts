import { calculateOrderQty } from '../executors/sizing';
import { SessionManager } from '../session/SessionManager';

describe('calculateOrderQty', () => {
  let sessionManager: SessionManager;

  beforeEach(() => {
    sessionManager = SessionManager.getInstance();
    sessionManager.cashMap.clear();
    sessionManager.capitalMap.clear();
    sessionManager.providerMap.clear();
    sessionManager.tradingMode = 'live';
  });

  it('should use default live allocation (95%) for standard assets', async () => {
    const mockBroker: any = {};
    const config = {
      allocationSessionId: 'session_1',
    };
    const callbacks = {
      getVirtualCash: () => 10000,
    };

    const result = await calculateOrderQty(mockBroker, config, callbacks, 'AAPL', 100, 10000);
    // tradeCapital = 10000 * 0.95 = 9500
    // qty = 9500 / 100 = 95
    expect(result.qty).toBe(95);
    expect(result.requiredCapital).toBe(9500);
  });

  it('should use default live allocation (5%) for options derivatives', async () => {
    const mockBroker: any = {
      lastPrices: new Map([['AAPL_CE_100', 5]]),
    };
    const config = {
      allocationSessionId: 'session_1',
      tradeOptions: true,
    };
    const callbacks = {
      getVirtualCash: () => 10000,
    };

    const result = await calculateOrderQty(mockBroker, config, callbacks, 'AAPL_CE_100', 5, 10000);
    // tradeCapital = 10000 * 0.05 = 500
    // qty = 500 / 5 = 100
    expect(result.qty).toBe(100);
  });

  it('should cap allocation at 10% during paper trading mode for standard assets', async () => {
    sessionManager.tradingMode = 'paper';
    const mockBroker: any = {};
    const config = {
      allocationSessionId: 'session_1',
    };
    const callbacks = {
      getVirtualCash: () => 10000,
    };

    const result = await calculateOrderQty(mockBroker, config, callbacks, 'AAPL', 100, 10000);
    // tradeCapital = 10000 * 0.10 = 1000
    // qty = 1000 / 100 = 10
    expect(result.qty).toBe(10);
  });

  it('should cap allocation at 2% during paper trading mode for options', async () => {
    sessionManager.tradingMode = 'paper';
    const mockBroker: any = {
      lastPrices: new Map([['AAPL_CE_100', 5]]),
    };
    const config = {
      allocationSessionId: 'session_1',
      tradeOptions: true,
    };
    const callbacks = {
      getVirtualCash: () => 10000,
    };

    const result = await calculateOrderQty(mockBroker, config, callbacks, 'AAPL_CE_100', 5, 10000);
    // tradeCapital = 10000 * 0.02 = 200
    // qty = 200 / 5 = 40
    expect(result.qty).toBe(40);
  });

  it('should enforce minimum quantity of 1 if capital is sufficient', async () => {
    sessionManager.tradingMode = 'paper';
    const mockBroker: any = {};
    const config = {
      allocationSessionId: 'session_1',
      allocationRatio: 0.001, // extremely small allocation ratio
    };
    const callbacks = {
      getVirtualCash: () => 10000,
    };

    const result = await calculateOrderQty(mockBroker, config, callbacks, 'AAPL', 100, 10000);
    // tradeCapital = 10000 * 0.001 = 10 (less than AAPL price 100)
    // but targetCapital (10000) >= tradePrice (100), so qty is set to 1
    expect(result.qty).toBe(1);
    expect(result.requiredCapital).toBe(100);
  });
});
