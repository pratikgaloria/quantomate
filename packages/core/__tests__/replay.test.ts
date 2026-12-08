import { Bar, BarSeries, ReplayDecision, ReplayMarketView, ReplaySettings, ReplayStrategy, runReplay, partialExitQuantity } from '../src';

const MINUTE = 60_000;
const source = (prices = [100, 101, 102, 103, 104, 105, 106, 107, 108, 109]): Bar[] => prices.map((price, index) => ({
  timestamp: index * MINUTE, open: price, high: price + 0.5, low: price - 0.5, close: price + 0.1, volume: 1,
}));
const settings = (overrides: Partial<ReplaySettings> = {}): ReplaySettings => ({
  initialCapital: 10_000, quantity: 10, sourceIntervalMs: MINUTE, slippageRate: 0,
  commissionPerOrder: 1, commissionPerUnit: 0.1,
  decisionTimes: [MINUTE, 2 * MINUTE, 3 * MINUTE, 4 * MINUTE],
  sessions: [{ sessionId: 'sample', openTime: 0, closeTime: 10 * MINUTE,
    entryStartTime: MINUTE, entryCutoffTime: 7 * MINUTE, squareOffTime: 8 * MINUTE }], ...overrides,
});
const entry = (direction: 'long' | 'short' = 'long'): ReplayDecision<{ target: number }> => ({
  action: 'entry', direction, protectiveStop: direction === 'long' ? 90 : 120,
  entryPriceBounds: { minimumExclusive: 90, maximumExclusive: 120 }, data: { target: 110 }, reason: 'sample-setup',
});
const strategy = (evaluate: ReplayStrategy<{ target: number }>['evaluate']): ReplayStrategy<{ target: number }> => ({ name: 'fixture', evaluate });

describe('Partial position lifecycle and quantity accounting', () => {
  test.each(['long', 'short'] as const)('%s realizes only exited units and reconciles the complete position', direction => {
    const remaining: number[] = [];
    const report = runReplay(new BarSeries(source()), strategy(context => {
      if (context.position) remaining.push(context.position.quantity);
      if (context.asOf === MINUTE) return entry(direction);
      if (context.asOf === 2 * MINUTE) return { action: 'manage', protectiveStop: direction === 'long' ? 90 : 120,
        data: { target: 111 }, reduce: { quantity: 4, reason: 'target-1-partial' } };
      if (context.asOf === 4 * MINUTE) return { action: 'exit', reason: 'target-2' };
      return { action: 'idle' };
    }), settings({ quantityStep: 1, slippageRate: 0.001 }));
    const sign = direction === 'long' ? 1 : -1;
    const bought = 101 * (1 + sign * .001);
    const gross = ((102 * (1 - sign * .001) - bought) * 4 + (104 * (1 - sign * .001) - bought) * 6) * sign;
    expect(report.fills.map(fill => fill.quantity)).toEqual([10, 4, 6]);
    expect(remaining).toContain(6);
    expect(report.positions).toHaveLength(1);
    expect(report.positions[0].position.quantity).toBe(10);
    expect(report.positions[0].grossProfit).toBeCloseTo(gross, 8);
    expect(report.positions[0].netProfit).toBeCloseTo(gross - 5, 8);
    expect(report.totalCommissions).toBe(5);
    expect(report.netProfit).toBeCloseTo(gross - 5, 8);
    expect(report.finalEquity).toBe(report.finalCash);
  });

  test.each(['long', 'short'] as const)('%s gap stops the whole position before reduction; intrabar stop closes only the residual', direction => {
    const bars = source(), stop = direction === 'long' ? 100 : 110;
    const price = direction === 'long' ? 95 : 115;
    const evaluate: ReplayStrategy<{ target: number }>['evaluate'] = context => {
      if (context.asOf === MINUTE) return entry(direction);
      if (context.asOf === 2 * MINUTE) return { action: 'manage', protectiveStop: stop, data: { target: 111 },
        reduce: { quantity: 5, reason: 'target-1-partial' } };
      return { action: 'idle' };
    };
    bars[2] = { timestamp: 2 * MINUTE, open: price, high: price + .5, low: price - .5, close: price, volume: 1 };
    const gap = runReplay(new BarSeries(bars), strategy(evaluate), settings({ quantityStep: 1 }));
    expect(gap.fills.map(fill => fill.quantity)).toEqual([10, 10]);
    expect(gap.fills[1].price).toBe(price);
    expect(gap.orders.some(order => order.reason === 'protective-stop-precedes-reduction')).toBe(true);
    bars[2] = { timestamp: 2 * MINUTE, open: 102, high: 112, low: 99, close: 102, volume: 1 };
    const intrabar = runReplay(new BarSeries(bars), strategy(evaluate), settings({ quantityStep: 1 }));
    expect(intrabar.fills.map(fill => fill.quantity)).toEqual([10, 5, 5]);
    expect(intrabar.fills[2]).toMatchObject({ timing: 'intrabar', price: stop, reason: 'protective-stop' });
    expect(intrabar.positions).toHaveLength(1);
  });

  test('keeps realized proceeds and residual exposure through truncation, rejects invalid reductions before mutation and rounds in steps', () => {
    const evaluate: ReplayStrategy<{ target: number }>['evaluate'] = context => context.asOf === MINUTE ? entry()
      : context.asOf === 2 * MINUTE ? { action: 'manage', protectiveStop: 90, data: { target: 111 },
        reduce: { quantity: 4, reason: 'partial' } } : { action: 'idle' };
    const truncated = runReplay(new BarSeries(source().slice(0, 3)), strategy(evaluate), settings({ quantityStep: 1 }));
    expect(truncated.status).toBe('incomplete');
    expect(truncated.positions).toHaveLength(0);
    expect(truncated.openPosition?.quantity).toBe(6);
    expect(truncated.finalEquity).toBeCloseTo(10007.2, 8);
    const complete = runReplay(new BarSeries(source()), strategy(evaluate), settings({ quantityStep: 1 }));
    expect(complete.fills.map(fill => fill.quantity)).toEqual([10, 4, 6]);
    expect(complete.positions[0].exitReason).toBe('session-square-off');
    const missing = runReplay(new BarSeries(source().filter((_, index) => index !== 2)), strategy(evaluate), settings({ quantityStep: 1 }));
    expect(missing.status).toBe('incomplete');
    expect(missing.orders.some(order => order.status === 'cancelled' && order.reason === 'noncontiguous-source')).toBe(true);
    expect(missing.fills.map(fill => fill.quantity)).toEqual([10, 10]);
    const crossedTrail = runReplay(new BarSeries(source()), strategy(context => context.asOf === MINUTE ? entry()
      : context.asOf === 2 * MINUTE ? { action: 'manage', protectiveStop: 105, data: { target: 111 },
        reduce: { quantity: 5, reason: 'partial' } } : { action: 'idle' }), settings({ quantityStep: 1 }));
    expect(crossedTrail.fills.map(fill => fill.quantity)).toEqual([10, 10]);
    expect(crossedTrail.fills[1].price).toBe(102); // Never grant a retroactive 105 stop fill.
    const invalid = runReplay(new BarSeries(source()), strategy(context => context.asOf === MINUTE ? entry()
      : context.position ? { action: 'manage', protectiveStop: 100, data: { target: 999 }, reduce: { quantity: 10, reason: 'bad' } }
      : { action: 'idle' }), settings({ quantityStep: 1 }));
    expect(invalid.positions[0].position.data.target).toBe(110);
    expect(invalid.diagnostics.some(item => item.code === 'invalid-reduction')).toBe(true);
    expect(partialExitQuantity(3, .5, 1)).toBe(1);
    expect(partialExitQuantity(1, .5, .5)).toBe(.5);
    expect(partialExitQuantity(1, .5, 1)).toBe(0);
    expect(() => runReplay(new BarSeries(source()), strategy(() => ({ action: 'idle' })), settings({ quantityStep: 3 }))).toThrow('quantity step');
  });
});

describe('Causal execution and position accounting', () => {
  test.each(['long', 'short'] as const)('%s fills next open and reconciles both fees, slippage and equity', direction => {
    const report = runReplay(new BarSeries(source()), strategy(context => {
      if (context.asOf === MINUTE) return entry(direction);
      if (context.asOf === 3 * MINUTE) return { action: 'exit', reason: 'target' };
      return { action: 'idle' };
    }), settings({ slippageRate: 0.001 }));
    const entryPrice = 101 * (direction === 'long' ? 1.001 : 0.999);
    const exitPrice = 103 * (direction === 'long' ? 0.999 : 1.001);
    const net = (exitPrice - entryPrice) * 10 * (direction === 'long' ? 1 : -1) - 4;
    expect(report.status).toBe('complete');
    expect(report.fills.map(fill => fill.timestamp)).toEqual([MINUTE, 3 * MINUTE]);
    expect(report.netProfit).toBeCloseTo(net, 8);
    expect(report.positions[0].netProfit).toBeCloseTo(net, 8);
    expect(report.totalCommissions).toBe(4);
    expect(report.finalEquity).toBe(report.finalCash);
    expect(report.equity[report.equity.length - 1].value).toBeCloseTo(report.finalEquity, 8);
  });

  test('bounded retained views and nested position copies cannot observe or mutate future/ledger state', () => {
    const views: ReplayMarketView[] = [];
    const report = runReplay(new BarSeries(source()), strategy(context => {
      views.push(context.market);
      expect(context.market.at(context.market.length)).toBeUndefined();
      expect(context.market.at(-1)?.timestamp).toBe(context.asOf - MINUTE);
      if (context.position) (context.position.data as { target: number }).target = 999;
      return context.asOf === MINUTE ? entry() : { action: 'idle' };
    }), settings());
    expect(views[0].length).toBe(1);
    expect(views[0].at(1)).toBeUndefined();
    expect(report.positions[0].position.data.target).toBe(110);
    expect(report.positions[0].exitReason).toBe('session-square-off');
    expect(report.fills[1].timestamp).toBe(8 * MINUTE);
  });

  test('protects on the entry minute, tightens only going forward, and fills gaps adversely', () => {
    const bars = source();
    bars[1] = { ...bars[1], low: 89 };
    const stopped = runReplay(new BarSeries(bars), strategy(context => context.asOf === MINUTE ? entry() : { action: 'idle' }), settings());
    expect(stopped.positions[0]).toMatchObject({ exitPrice: 90, exitTime: MINUTE, exitReason: 'protective-stop' });
    expect(stopped.fills[1].timing).toBe('intrabar');

    const gapBars = source();
    gapBars[1] = { ...gapBars[1], low: 95 }; // Cannot retroactively trigger the later 100.5 trail.
    gapBars[2] = { timestamp: 2 * MINUTE, open: 98, high: 99, low: 97, close: 98, volume: 1 };
    const trailed = runReplay(new BarSeries(gapBars), strategy(context => {
      if (context.asOf === MINUTE) return entry();
      if (context.asOf === 2 * MINUTE) return { action: 'manage', protectiveStop: 100.5, data: { target: 110 } };
      return { action: 'idle' };
    }), settings());
    expect(trailed.positions[0]).toMatchObject({ exitPrice: 98, exitTime: 2 * MINUTE });
    expect(trailed.fills[1].timing).toBe('open');
  });

  test('rejects entry price bounds and insufficient equity instead of scaling size', () => {
    const report = runReplay(new BarSeries(source()), strategy(() => ({ ...entry(), action: 'entry', direction: 'long',
      protectiveStop: 90, entryPriceBounds: { minimumExclusive: 90, maximumExclusive: 100.5 }, data: { target: 110 }, reason: 'bounds' })), settings());
    expect(report.fills).toHaveLength(0);
    expect(report.orders.some(order => order.reason === 'entry-price-outside-bounds')).toBe(true);
    const poor = runReplay(new BarSeries(source()), strategy(() => entry()), settings({ initialCapital: 100 }));
    expect(poor.orders.some(order => order.reason === 'insufficient-equity')).toBe(true);
  });

  test('flags missing/truncated sessions, cancels gap entries, and never fabricates final liquidation', () => {
    const missing = source().filter((_, index) => index !== 1);
    const gap = runReplay(new BarSeries(missing), strategy(context => context.asOf === MINUTE ? entry() : { action: 'idle' }), settings());
    expect(gap.status).toBe('incomplete');
    expect(gap.fills).toHaveLength(0);
    expect(gap.diagnostics.some(item => item.code === 'missing-source')).toBe(true);
    const truncated = runReplay(new BarSeries(source().slice(0, 3)), strategy(context => context.asOf === MINUTE ? entry() : { action: 'idle' }), settings());
    expect(truncated.status).toBe('incomplete');
    expect(truncated.openPosition).toBeDefined();
    expect(truncated.fills).toHaveLength(1);
    expect(truncated.finalEquity).toBeCloseTo(10_000 + (102.1 - 101) * 10 - 2, 8);
  });
});

describe('Replay protection and order precedence', () => {
  test.each(['long', 'short'] as const)('%s gap fills at the observed worse open', direction => {
    const bars = source();
    const price = direction === 'long' ? 85 : 125;
    bars[2] = { timestamp: 2 * MINUTE, open: price, high: price + 1, low: price - 1, close: price, volume: 1 };
    const report = runReplay(new BarSeries(bars), strategy(context => context.asOf === MINUTE ? entry(direction) : { action: 'idle' }), settings());
    expect(report.positions[0]).toMatchObject({ exitPrice: price, exitTime: 2 * MINUTE, exitReason: 'protective-stop' });
    expect(report.fills[1].timing).toBe('open');
  });

  test('one fill resolves a pending exit and a stop gap; invalid management cannot loosen protection', () => {
    const bars = source();
    bars[3] = { timestamp: 3 * MINUTE, open: 85, high: 86, low: 84, close: 85, volume: 1 };
    const report = runReplay(new BarSeries(bars), strategy(context => {
      if (context.asOf === MINUTE) return entry();
      if (context.asOf === 2 * MINUTE) return { action: 'manage', protectiveStop: 80, data: { target: 999 } };
      if (context.asOf === 3 * MINUTE) return { action: 'exit', reason: 'flip' };
      return { action: 'idle' };
    }), settings());
    expect(report.fills).toHaveLength(2);
    expect(report.positions[0].position.protectiveStop).toBe(90);
    expect(report.positions[0].position.data.target).toBe(110);
    expect(report.positions[0].exitReason).toBe('protective-stop');
    expect(report.diagnostics.map(item => item.code)).toEqual(expect.arrayContaining(['invalid-management', 'simultaneous-exit-and-stop']));
  });
});

test('generic strategies need not invent stops or target bounds', () => {
  const report = runReplay(new BarSeries(source()), strategy(context => context.asOf === MINUTE
    ? { action: 'entry', direction: 'long', data: { target: 0 }, reason: 'plain-crossover' }
    : { action: 'idle' }), settings());
  expect(report.status).toBe('complete');
  expect(report.positions).toHaveLength(1);
  expect(report.positions[0].position.protectiveStop).toBeUndefined();
  expect(report.positions[0].exitReason).toBe('session-square-off');
});
