# Shared chronological replay

`runReplay` separates decisions, pending orders, fills and accounting. It contains
no CQS rules or legacy-strategy compatibility branches. Strategies receive a
bounded, completed market prefix and a copied position snapshot.

- Source candles are opening-stamped. A decision after one candle closes can fill
  at the next contiguous opening event, with adverse slippage and explicit fees.
- Active protective stops use the following observed opening/range; trails cannot
  loosen and never fill retrospectively in the candle which calculated them.
- Entry price bounds and protective stops are optional generic execution controls.
  CQS supplies both; a crossover strategy is not forced to invent dummy levels.
- The ledger owns cash, positions and fills. Both entry and exit fees are included
  in closed-position net profit; slippage is already included in fill prices.
- Intrabar stop timestamps identify the source candle, not an exact tick. Each fill
  carries `timing` so callers can avoid claiming tick precision.
- In this version, explicit session schedules include deterministic square-off.
  Overnight strategies need a documented holding/margin/financing policy before
  migration; copying their signals into an intraday schedule changes their meaning.
- Missing source coverage or remaining exposure makes a report incomplete. There
  is no fabricated final-close liquidation or implicit quantity scaling/leverage.

Pass a `ReplayStrategy<PositionData>` with a pure `evaluate(context)` method.
Entry decisions supply direction and strategy-owned position data. `manage`
replaces strategy data and tightens the protective stop. It can also request
`reduce: { quantity, reason }` when settings specify an aligned `quantityStep`.
The reduction fills at the next source open; a breached opening stop or scheduled
square-off closes the whole remaining quantity first. A valid opening reduction
can be followed by a range stop on the residual in the same minute. Each executed
leg pays its own per-order and actual-quantity fee.

Open position `quantity` means remaining units. Closed position summaries restore
the original entry quantity and aggregate realized P&L and fees across every exit.
Their `exitPrice` is the final fill, so do not calculate whole-position P&L from it
after a reduction. Use position totals or sum quantity-weighted fills. No position
is counted closed until all units are exited. `partialExitQuantity` performs
fractional booking rounded down to a supplied step, retaining at least one step.

The execution identifier is `next-open-protective-stop-partials-v2` when quantity
steps are selected. Full-position consumers omit this optional setting and retain
their original execution ledger. See [CQS partial-exit contract](../../../../docs/cqs_partial_exits.md)
for the integration and consumer migration requirements.

The research layer chooses the session clock, data provenance and cost policy;
core validates execution inputs but permits zero-cost deterministic fixtures.
Research reports should use explicit, nonzero friction assumptions.
