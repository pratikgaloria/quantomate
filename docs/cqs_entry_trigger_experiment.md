# CQS fresh-signal entry experiment

Rules fixed November 10, 2026, before running this experiment. This sample is already inspected exploratory data, not held-out validation.

## Hypothesis and fixed comparison

Persistent entry conditions may permit repeated entries from one signal episode. Test a single `setup-edge` gate against the provider-daily v2 baseline. Apply the identical gate to v3's half-T1 policy as a secondary comparison. Keep seed, history, quantity, costs, setup priority and exit rules unchanged. Do not search cooldown lengths or tune after seeing results. Both positive and negative comparisons will be recorded.

## Exact rule

A valid setup has its existing raw entry predicates **and** valid stop/target geometry. At a flat-position Q decision, retain the normal highest-priority candidate. Under `setup-edge`, accept it only if that same setup did not independently qualify at the immediately preceding eligible Q decision. Test the previous setup in isolation so a change of priority does not manufacture an edge. If the highest-priority candidate is stale, skip the event rather than falling through to a lower setup.

The first eligible decision of each session starts armed. Later valid entry attempts require the previous eligible snapshot; missing history is an explicit error, not permission to enter. Equality and invalid geometry follow existing strict predicates: a failed valid-entry condition breaks an episode. A price/level/trend change that makes the setup valid again can rearm it.

The gate is independent of fills and position history. A signal occurring while another position is held, or whose next-open order is cancelled, is not retried continuously. Existing positions are managed exactly as before. This also filters initial entries into already-continuous signals, not just entries previously filled under the same setup. Session resets are explicit.

This is a **valid-condition edge** experiment, not proof of a new physical touch of a pivot. A stale observed H/T touch combined with a genuinely changed trend/geometry can create another valid episode. Requiring a new price-range touch would be a distinct experiment and is not bundled here.

## Ownership and versions

Entry qualification and trigger checks belong to CQS in the library. They use only the current and preceding completed snapshots, keep evaluation stateless and require no core execution changes. The default `persistent` trigger preserves all existing variants.

- `provider-daily`, no partials, `setup-edge`: `cqs-v4-no-partials-setup-edge-provider-daily`.
- `provider-daily`, half T1, `setup-edge`: `cqs-v5-half-t1-setup-edge-provider-daily`.

Fixed comparison settings: May 1–October 30, 2026; macro seed January 1; quantity 1; capital 100,000; slippage 0.0001; order commission 1; per-unit commission 0. Half-booking variants use quantity step 0.5 in the point model. Matched NIFTY buy-and-hold and 2x-friction results remain mandatory.

Validation covers repeated decisions, valid/invalid/rearmed episodes, priority changes, first-session decisions, missing predecessor history, unchanged position management, causal snapshot prefixes and exact regression of v1/v2/v3. Re-entry counts and skipped decisions are descriptive: a complete counterfactual replay, not subtraction of previously losing trades, determines performance.

## Results on the fixed sample

Both new variants use the same 125 sessions (May 4–October 30), 46,875 evaluated minutes and saved provider daily calendar as their comparators. Amounts are INR in the underlying point model. No broker login or provider download was required.

| Metric | v2 persistent | v4 setup-edge | v3 half T1 | v5 setup-edge + half T1 |
|---|---:|---:|---:|---:|
| Closed positions | 294 | 289 | 294 | 289 |
| Partial fills | 0 | 0 | 69 | 67 |
| Net P&L | -1,771.04 | -1,715.03 | -1,800.67 | -1,751.32 |
| Win rate | 30.95% | 31.14% | 32.65% | 32.53% |
| Profit factor | 0.564 | 0.570 | 0.552 | 0.557 |
| Maximum drawdown | 1.91% | 1.85% | 1.92% | 1.87% |
| Daily Sharpe | -6.218 | -6.156 | -6.522 | -6.530 |
| Daily Sortino | -6.317 | -6.288 | -6.478 | -6.510 |
| Commissions | 588 | 578 | 657 | 645 |
| Net P&L at 2x friction | -3,573.07 | -3,460.15 | -3,627.88 | -3,518.26 |

Primary comparison: +56.01 net P&L versus v2. Secondary comparison: +49.35 versus v3. Both remain negative and trail matched NIFTY point-model buy-and-hold (-1,017.16) on absolute and risk-adjusted measures. Half-booking's risk-adjusted metrics worsen slightly despite its small absolute improvement. No profitability or statistical-significance claim follows, and the default remains `persistent`.

Each edge run records 16 suppressed **flat-position decision events**: daily-floor long 12, hourly-rejection short 3, opening-drive long 1. Those events are not 16 independent trades; the full counterfactual has five fewer positions. Individual setup attribution is mixed: daily-floor long becomes worse in the primary comparison even though its position count falls. This narrow gate does not establish a general solution to the baseline's losses.

## Verification and implementation

- Extracted existing entry qualification into `packages/library/src/strategies/cqs/entryDecision.ts`, preserving arithmetic, priority and geometry. The trigger function evaluates the prior same-setup condition independently of the priority winner. No persistent strategy state or core execution API change was introduced.
- All 578 v4 fills and 645 v5 fills reconcile, including quantity and fees. All 289 actual entries per variant pass a separate preceding-condition check. Full saved-input results reproduce exactly.
- Each variant passes 920 prefix snapshots and 34,776 overlapping snapshots/flat entry decisions with no differences. Client position totals and final capital reconcile.
- Frozen v1/v2/v3 replay ledgers reproduce exactly, including orders, fills, equity and diagnostics. Extra trigger metadata does not change those ledgers.
- All 36 library tests pass. New fixtures cover continuous qualification, invalid-geometry rearming, session start, missing predecessor rejection, priority switching and unchanged management. Server fixtures force an opening-drive stop during a continuous signal; both booking policies and future-daily mutation checks pass.
- Server/client feature checks, UI server/Trade/MCP type checks and client production build pass. Existing Sass/AnyChart/build-size warnings remain. No browser was opened.

## CLI and API

```bash
npm run backtest:cqs -- --history-source cache \
  --macro-policy provider-daily --macro-seed 2026-01-01 \
  --entry-trigger setup-edge \
  --start 2026-05-01 --end 2026-10-30 \
  --capital 100000 --quantity 1 --slippage 0.0001 \
  --commission-order 1 --commission-unit 0 \
  --output /tmp/cqs-setup-edge.json
```

For v5, add `--target1-booking half --quantity-step 0.5`. The API uses `parameters.entryTrigger: "setup-edge"`; provider-daily is required. The default CLI/API trigger is `persistent`. Results save the variant, resolved parameters, `entryTriggerPolicy`, `suppressedEntryDecisions` and full diagnostic reasons. The audit groups suppressions by setup.

## Manual UI verification

Restart the UI server and refresh the client. Select CQS with `provider-daily`, macro seed `2026-01-01`, source `cache`, entry trigger `setup-edge`, quantity 1 and the fixed dates/costs above. With booking `none`, expect v4, 289 positions, -1,715.03 net P&L and 16 skipped persistent-signal decisions. With booking `half` and quantity step 0.5, expect v5, 289 positions, 67 partial fills and -1,751.32 net P&L. Switching to `persistent` should recover v2/v3.

Browser verification remains manual. A stricter physical fresh-touch rule, provisional higher-timeframe states, alternative targets or parameter searches remain separate work. This experiment is retained for reproducibility rather than promoted as a new default.
