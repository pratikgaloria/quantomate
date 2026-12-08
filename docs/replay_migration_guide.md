# Migration to the shared replay engine

Status: CQS uses the new path; legacy strategies are not migrated automatically.
User approved R1 and authorized useful core improvements with migration documented.

## Architecture

Core owns observed market access, pending orders, fills, protective stops, positions
and the cash/equity ledger. Library strategies own indicators, predicates and typed
position-management data. Data preparation owns session aggregation and available-at
times. UI/API/CLI all invoke the same CQS orchestration service.

There are no legacy mode switches inside replay. The old UI/MCP simulations remain
separate entry points until deliberately replaced, rather than being emulated by a
compatibility layer in the new execution engine.

## Existing strategy migration checklist

| Concern | Current paths | Required migration |
|---|---|---|
| Strategy contract | `Strategy.evaluate(series,index,context)` | Implement `ReplayStrategy<Data>` using `context.market` and copied `context.position`; no independent synthetic position replay. |
| Indicator access | Named full-series maps | Prepare causal indicator timelines once and expose values at the observed index/available-at time; test prefix invariance. |
| Signal execution | UI same-close; MCP has its own execution rules | Next-contiguous-open market fills; expect changed trades/P&L. Do not compare returns without execution-policy labels. |
| Entry restrictions | Often implicit | Optional entry price bounds; omit them when the strategy has no such constraint. |
| Risk protection | Strategy code plus simulator name checks | Optional protective stop and monotonic `manage` updates. No strategy-name branches in core. |
| State | Some strategies reconstruct their own historical position | Read actual filled position and typed `data`; update data through a management decision. |
| Holding policy | Strategies may hold across days | Current replay is scheduled intraday. Add an explicit overnight holding/financing/margin policy before moving daily crossovers. |
| Quantity/capital | UI fixed 100 units, capital inferred from final price | Explicit fixed quantity and initial capital; insufficient-equity orders are rejected. Futures/option multipliers and margin require their own documented model. |
| Costs | Different assumptions across UI/MCP | Explicit adverse slippage, cost per order and cost per unit. Instrument-specific statutory fees remain a later model. |
| Equity/statistics | Rebuilt separately from entry/exit pairs | Use the ledger's marked equity and net closed-position P&L; do not subtract slippage twice. |
| Live execution | Position transition precedes broker acknowledgement | Keep live migration separate; acknowledge fills and preserve contract/quantity identity before updating authoritative state. |

Before migrating each strategy, record deterministic old results, preserve its signal
predicates in a feature fixture, and attribute changes separately to strategy logic,
fill timing, cost assumptions and holding policy. Do not optimize parameters just to
recover an old return number produced by a different fill model.

## Shared UI corrections in this change

Backtest parameter forms now use the server's strategy metadata, eliminating a
second backtest schema. The separate custom/live strategy catalogue is not migrated.
CQS is offered for backtesting, not for live bot creation.

Trade history and trade analysis share `buildBacktestPositions`, which multiplies
price change by actual quantity and subtracts BOTH leg commissions. This fixes the
old per-unit/no-fee display calculation for all full-position backtest round trips.
Win/loss metric cards use server-reported monetary totals. Legacy server profit/loss
aggregation still excludes entry fees; migrating those engines must replace that
aggregation with ledger totals. Existing legacy execution behavior is unchanged.

Money formatting supports an explicit report currency (CQS uses INR with a stated
unit-model assumption). Legacy reports default to USD until their currency is made
explicit. Price quotes remain numeric values; the equity chart already plots percent
returns and its title is corrected accordingly. Browser-local chart time is labelled
separately from the Asia/Kolkata decision clock.

## Deliberately deferred

Derivative contract price/multiplier/margin
models; overnight financing; quote-depth and volume-based market impact; live fill
reconciliation; legacy UI/MCP unification. None is hidden inside CQS-specific core
branches. Phase-one results identify the simplified no-partials point-model variant.

## Partial-position migration (November 8, 2026)

The opt-in replay now supports quantity-stepped reductions attached to management
decisions. Full-position consumers need no new setting. For reductions, pass an
explicit `quantityStep` and keep reduction quantities aligned. Open position
quantity means remaining units; closed position quantity means original units.
One position can have more than two fills. Read the ledger's accumulated P&L and
fees or sum actual fill quantities; the final `exitPrice` cannot price every leg.

TradeList and TradeAnalysisChart now aggregate all exits of a position and show a
weighted exit price, with partial legs available in the price-cell tooltip. They
retain full-exit behavior for existing strategies. Chart markers identify partial
target exits separately. Legacy UI/MCP execution, custom/live trading and broker
order placement have not migrated. See [the shared contract](cqs_partial_exits.md).

## Historical-provider migration

The new `@quantomate/data/history` path offers strict historical-only sources, an
immutable source-separated archive and a missing-range loader with exchange policy
injection. New research runners can reuse it without altering `DataService.provider`.
The older KiteDataProvider's interval fallback and empty-on-error behavior are not
used for CQS history; migrating other research callers should adopt the explicit
HistoricalSource contract and surface coverage/authentication failures.
See [historical-data setup](cqs_history_data.md).
