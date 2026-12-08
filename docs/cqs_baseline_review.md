# CQS frozen baseline review

Reviewed November 7, 2026. Variant: `cqs-v1-no-partials-confirmed`.

The implementation reproduces its declared execution and accounting model. This sample does not demonstrate a profitable edge. This review keeps the original rules and parameters fixed; no setup was disabled and no parameter was selected from the observed results.

## Sample and costs

NIFTY 50, requested May 1–October 30, 2026; actual evaluated sessions May 4–October 30. There are 125 complete sessions, 46,875 evaluated minute candles and two additional minute warmup sessions. Capital 100,000, quantity 1, both directions; slippage 0.0001 per fill, commission 1 per order and 0 per unit. Amounts are INR in the underlying point model, not executable options or futures returns.

## Verification

- All 636 fills reconcile to source minute opens or previously active stops, with adverse slippage and explicit fees.
- All 318 closed positions reconcile; no overlapping or overnight positions. Entry-window and square-off checks pass.
- Replaying with a decision observer reproduces the complete saved replay, including equity, fills, orders and diagnostics.
- 2244 management decisions preserve monotonic stops. There are 65 recorded first-target management transitions.
- 920 decision snapshots match after removing later sessions and daily history at five complete-session checkpoints. This supplements the existing intraday future-price perturbation fixture; it is not proof of the source document’s intent.
- The earlier cache-only run reproduced the report, chart data and research payload exactly apart from provenance counters, with zero provider requests.

## Performance and cost decomposition

| Measure | Value |
|---|---:|
| Net P&L | -2250.22 |
| Net mean per position | -7.08 |
| Mean winner / mean loser | 24.93 / -20.11 |
| Commissions | 636.00 |
| Slippage | 1503.65 |
| Same-fill reference-price P&L | -110.56 |
| Longest consecutive losing-position streak | 11 |
| Matched buy-and-hold P&L | -1017.16 |

Adding back costs describes the same recorded fills only. It is not a zero-friction strategy rerun: changed fills can change later decisions, target checks and available positions. The actual 2x-cost rerun produces 305 trades and -4,235.34 net P&L. The baseline fails the absolute-return and risk-adjusted benchmark comparison on this sample.

## Setup attribution

| Setup | Trades | Win rate | Net P&L | Same-fill reference P&L |
|---|---:|---:|---:|---:|
| daily-ceiling-short | 91 | 28.6% | -542.16 | 71.43 |
| daily-floor-long | 96 | 25.0% | -716.10 | -70.71 |
| early-spring-long | 8 | 37.5% | 8.53 | 62.28 |
| hourly-breakout-long | 34 | 26.5% | -483.19 | -254.73 |
| hourly-rejection-short | 55 | 38.2% | -46.01 | 324.55 |
| opening-drive-long | 34 | 26.5% | -471.29 | -243.38 |
| opening-breakdown-short | 0 | — | 0.00 | 0.00 |

These are contributions to the mixed, priority-ordered strategy. They do not predict results from running or disabling a setup in isolation. The eight early-spring trades provide insufficient evidence to select that setup as an edge.

## Monthly attribution

| Month | Trades | Net P&L |
|---|---:|---:|
| 2026-05 | 44 | -194.73 |
| 2026-06 | 62 | -547.41 |
| 2026-07 | 62 | -650.51 |
| 2026-08 | 47 | -338.68 |
| 2026-09 | 43 | -81.76 |
| 2026-10 | 60 | -437.13 |

Every observed month is net negative. All six months are now inspected research data; none should subsequently be described as untouched out-of-sample validation.

## Exit behavior and repeat entries

| Exit | Trades | Net P&L |
|---|---:|---:|
| protective-stop | 260 | -1996.53 |
| session-square-off | 5 | 56.07 |
| synchronized-flip | 41 | -665.89 |
| target-2 | 12 | 356.14 |

Protective-stop exits include 76 profitable positions; the label does not mean every stop lost money. Targets are evaluated on Q closes, while previously active stops execute against minute ranges. Those intentional execution rules can produce many more stop exits than target exits.

There are 59 immediately preceding same-setup/same-direction repeats within ten minutes in the same session, contributing -426.07. This is descriptive attribution, not the performance of a re-entry filter. A filter changes later opportunities and needs its own complete replay.

## Invalid geometry is being rejected

| Setup | Rejected decisions | T1 wrong side | Target ordering invalid |
|---|---:|---:|---:|
| daily-ceiling-short | 249 | 124 | 139 |
| opening-breakdown-short | 55 | 55 | 0 |
| daily-floor-long | 208 | 152 | 58 |
| hourly-rejection-short | 1047 | 813 | 683 |
| opening-drive-long | 104 | 104 | 0 |
| early-spring-long | 21 | 0 | 21 |

Reasons can overlap. These are repeated decision timestamps, not independent trading opportunities. Sixteen additional queued entries were cancelled because the slipped next-open price no longer fit the frozen bounds.

Example: May 5 at 09:28 IST, opening-breakdown short candidate price 23,981.85, stop 24,047.15, T1 daily pivot 24,139.58 and T2 daily support 23,988.97. Both targets were above the short-entry price. Skipping this candidate is correct under the declared rules. All 55 opening-breakdown rejections had T1 on the wrong side. Retargeting would be a strategy change, not a fill-engine correction.

## Daily and weekly price basis

The baseline intentionally reconstructs daily OHLC from complete minute sessions where available and uses provider daily candles for older macro warmup. These two closing-price conventions are not interchangeable. On May 29, provider daily close is 23,547.75 while the final minute closes at 23,609.30, a 61.55-point difference; their open, high and low agree.

NSE explains that the NIFTY closing index uses the final half-hour weighted closing prices of its constituents: [NSE indices FAQ](https://www.nseindia.com/static/products-services/indices-faqs). Zerodha also describes differing daily versus intraday sources: [OHLC differences](https://support.zerodha.com/category/trading-and-markets/charts-and-orders/charts/articles/why-are-the-ohlc-values-on-daily-and-hourly-charts-different). These sources explain why a difference can be legitimate; they do not independently validate every archived candle.

Consequences: D/W pivot targets depend on the chosen basis. The boundary between provider-daily warmup and reconstructed sessions also moves with the requested range. Causality and saved-input repeatability pass, but cross-range warmup invariance is not established. Before tuning target rules, define a consistent D/W source and availability policy as an explicit new variant. Do not silently replace the frozen baseline. Official final closes must only become available after publication; do not expose an after-market correction at 15:30 unless that timing is justified.

## Phase-two order

1. Define and implement an explicit D/W price-basis and availability policy, with range-overlap regression checks and separately identified results. Preserve this baseline artifact for comparison.
2. Add reusable partial-position accounting and quantity-step handling, then a CQS-specific 50% T1 decision policy. Specify next-open fills, stop precedence, per-order fees and odd-lot behavior before changing core. This is original-strategy fidelity work; it is not presumed profitable.
3. Evaluate one separately versioned fresh-touch/rearm experiment. Use complete replay comparisons, rather than subtracting the losses of repeated trades.
4. Only then study revised target hierarchy, provisional higher-timeframe states and volatility-normalized settings. Freeze each experiment before evaluation. Use new, untouched regime-diverse data and walk-forward validation before any viability claim.

No core execution API, entry/exit policy, defaults or live-trading code was changed by this review. The common replay summary accepts a setup-label function and exchange-date function; source-fill and snapshot checks remain CQS-specific.

## Reproduce the audit

```bash
npm run backtest:cqs:audit -- \
  --input /path/to/cqs-six-month-kite.input.json \
  --result /path/to/cqs-six-month-kite.json \
  --output /tmp/cqs-six-month-audit.json
```

The audit is offline and writes only its requested output. It rejects overwriting its inputs. The feature workflow includes a serialized-result audit and deliberately altered fill rejection. Server feature checks and TypeScript validation pass.
