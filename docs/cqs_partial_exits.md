# Partial exits: shared execution contract and CQS policy

Implemented November 8, 2026 under the user's authorization to proceed with shared partial accounting. This changes the opt-in replay API; legacy simulation and existing non-CQS strategies keep their current path.

## Shared contract

- `ReplayPosition.quantity` is the currently open quantity. One entry can have several exit fills. `ReplayClosedPosition.position.quantity` is the original entry quantity; a closed position appears only after all quantity is exited. Its P&L and commissions aggregate every fill. `exitPrice`, `exitTime` and `exitReason` describe the final fill, not an average exit or a partial-leg profit calculation.
- A management decision can request a reduction alongside a monotonic stop update. Reduction orders fill at the next source-minute open with adverse slippage, never retroactively at a target. Quantity changes only on an actual fill. Per-order costs apply to each executed leg; per-unit costs use that leg's quantity.
- Reductions require an explicit positive `quantityStep`. Entry and requested reduction quantities must be aligned. A reduction must leave at least one step open; full liquidation uses a normal exit decision. Invalid reductions are rejected before management state is changed.
- At the next open, scheduled square-off has priority. If the active stop is already breached, cancel the reduction and stop the entire remaining position once. Otherwise fill the reduction at the open, then apply the active stop to the remaining quantity against that minute's range. If the newly proposed stop is already beyond the decision close, queue a full exit instead of a reduction.
- Full-position strategies need no quantity-step setting. Their saved fill, order, position and equity ledgers must still reproduce exactly. The partial-capable replay is labelled with a new execution-policy identifier when quantity-step execution is selected.
- Incomplete source coverage, missing final liquidation, queued-order cancellation and session cutoffs retain the existing failure semantics.

## CQS-specific policy

The new variant builds on provider-daily v2. Stop breach, synchronized flip and T2 retain their full-exit priority. On the first eligible Q close reaching T1, tighten the stop using the current rule and request 50% of the open quantity, rounded down to the quantity step. Do this once per position. `target1Reached` records the observed milestone, not a claimed fill; the fill ledger proves actual booking.

Odd step counts round down: quantity 3, step 1 reduces 1 and retains 2. Configurations unable to book any partial (quantity 1, step 1) fail upfront for this variant. In the divisible underlying point model, quantity 1 and step 0.5 is a valid research configuration, not an exchange lot-size claim. Actual derivatives require contract-specific lots and verified costs later.

T1 remains a close-confirmed market decision. A following opening gap can produce a worse execution or trigger the full stop. If price reaches T2 on the same decision, close everything once; do not create a redundant T1 order. An additional order fee can make partial booking worse.

## Consumer changes and validation

Backtest trade rows and analysis must aggregate one entry plus all exits by position and actual quantities. Partial fills do not increase the completed-position trade count. Cumulative P&L, winners, setup attribution and cost sensitivity use complete position totals. Final exit price remains separately available while UI position summaries show the quantity-weighted exit price.

The offline audit must reconcile exited quantity, all leg fees, realized P&L, stop-versus-reduction precedence and residual exposure. Regression runs cover both frozen no-partial variants. Feature fixtures cover long/short cash and equity, fractional/odd steps, stop gaps, intrabar residual stops, T2 priority, square-off and truncated data.

No consumer may continue assuming `fills.length === 2 * positions.length` or compute whole-position P&L from the final exit price after a partial. The authoritative fields are the complete position totals and fill quantities. This requirement is recorded for future legacy/MCP migrations.

## Implemented configuration

New variant: `cqs-v3-half-t1-provider-daily`. CQS parameters `target1Booking: "half"` and `quantityStep` select it; provider-daily history with a fixed macro seed is required. Defaults remain `target1Booking: "none"` and quantity step 1, so existing variants keep their full-position policy. The step matters to execution only when partial booking is enabled.

```bash
npm run backtest:cqs -- --history-source cache \
  --macro-policy provider-daily --macro-seed 2026-01-01 \
  --target1-booking half --quantity-step 0.5 \
  --start 2026-05-01 --end 2026-10-30 \
  --capital 100000 --quantity 1 --slippage 0.0001 \
  --commission-order 1 --commission-unit 0 \
  --output /tmp/cqs-half-t1.json
```

An offline `--input` replay inherits the saved data's macro policy; pass the booking and step flags explicitly. The API uses the same strategy parameters. No authenticated broker session or network access is needed for the saved six-month archive.

## Frozen-sample comparison

NIFTY underlying-point model, May 1–October 30, 2026, actual evaluated dates May 4–October 30; 125 sessions and 46,875 minutes. Both compared variants use identical provider daily history seeded January 1, quantity 1, capital 100,000, adverse slippage 0.0001 and commission 1 per executed order. Fractional step 0.5 is an explicitly chosen model-unit convention.

| Metric | Provider daily, no partials | Half at T1 |
|---|---:|---:|
| Completed positions | 294 | 294 |
| Actual T1 partial fills | 0 | 69 |
| Total entry/exit fills | 588 | 657 |
| Net P&L | -1,771.04 | -1,800.67 |
| Win rate | 30.95% | 32.65% |
| Profit factor | 0.564 | 0.552 |
| Total commissions | 588.00 | 657.00 |
| Total slippage | 1,388.99 | 1,388.99 |
| Maximum drawdown | 1.91% | 1.92% |
| Daily Sharpe | -6.218 | -6.522 |
| Daily Sortino | -6.317 | -6.478 |
| Net P&L at 2x friction | -3,573.07 | -3,627.88 |

The partial variant loses 29.63 more after costs. Commissions increase by 69; the higher win rate does not imply better expectancy. Both variants remain unprofitable and trail matched point-model buy-and-hold (-1,017.16). This is fidelity and infrastructure work on an already inspected sample, not an optimization or a profitable-strategy claim. Defaults have not been promoted based on these results.

Verification completed:

- All 657 source fills, exited quantities, per-leg costs and 294 complete position totals reconcile. The complete saved-input result reproduces exactly.
- All 294 client position summaries, 69 positions with multiple exits and final cumulative capital reconcile to the server ledger.
- The full replay ledgers of both frozen no-partial variants still reproduce exactly, including fills, orders, diagnostics and equity.
- The v3 audit retains 920 prefix checks and 34,776 overlapping snapshots/flat entry decisions with zero differences.
- Nineteen core tests and 34 library tests pass. Core fixtures cover long/short realization, residual marked equity, adverse gap precedence, same-minute reduction/residual stop, square-off, missing/truncated data, invalid requests and odd/fractional steps.
- Server feature checks include actual synthetic T1 booking, quantity conservation, fee counting, invalid sizes and unsupported macro-policy rejection. Two client accounting tests pass (Node 24 in this environment; native TypeScript import requires a sufficiently recent Node runtime).
- UI server, Trade and MCP TypeScript validation and the client production build pass. Existing Sass/AnyChart/build-size warnings remain.

## Manual UI verification

Restart the UI server and refresh the client. Select CQS with `provider-daily`, fixed seed `2026-01-01`, source `cache`, target-one booking `half`, quantity `1`, quantity step `0.5` and May 1–October 30 with the costs above. Expected: v3 identifier, 294 closed positions, 69 partial fills and net P&L -1,800.67. T1 partial fills are circles on the price chart. Trade History shows one row per completed position, a weighted exit price and each exit's quantity/price/reason in the price-cell tooltip. The final cumulative value should be 98,199.33.

Switching booking to `none` should recover v2's -1,771.04. Selecting `half` with quantity 1 and step 1 must report the explicit minimum-step error. Browser verification remains manual; no browser was opened during implementation.

The next separately versioned research experiment is fresh-touch/rearm behavior. Live broker partial fills, derivative lot discovery and contract identity remain outside this change.
