# CQS daily/weekly price policy

Implemented November 8, 2026. This is phase-two data consistency work. Entry/exit predicates, stops, quantity and friction settings are unchanged.

## Two explicit research variants

| Selection | Saved variant | Daily/weekly basis |
|---|---|---|
| `baseline-mixed` | `cqs-v1-no-partials-confirmed` | The frozen phase-one convention: minute-reconstructed daily candles where available, provider daily candles for older warmup |
| `provider-daily` | `cqs-v2-no-partials-provider-daily` | Provider daily OHLC throughout the macro seed interval; weeks aggregated from that same daily stream |

The default remains the frozen baseline. Select the new policy explicitly. Minute candles continue to supply Q/T/H, current observed prices and execution in both variants. Daily reconciliation still records their differences from provider daily OHLC; a price difference is not automatically a data error.

The reason for this distinction is described in the [baseline review](cqs_baseline_review.md#daily-and-weekly-price-basis). Provider daily closes can represent published closing prices rather than the final minute's last price. The new policy does not silently overwrite any archived candles.

## Availability clock

1. A provider daily candle for session D becomes usable at the **next calendar-confirmed trading session's 09:15 IST open**. Its final OHLC is never used in D's decisions.
2. Weekly candles use exchange-local Monday–Sunday calendar weeks, including explicitly supported full-length weekend sessions. A completed week becomes usable only after the week has ended **and** every constituent daily candle has become usable. Normally this is the next session's open; a Monday holiday moves it to Tuesday or the next actual session.
3. The first calendar week in the seed interval is discarded because it can be truncated. Confirmed PTRD/FLOW initialization still needs prior completed candles; insufficient history fails instead of inventing neutral state.
4. The final daily row has no known next session in the supplied calendar and remains unpublished inside that dataset. Appending a later session can publish it at that later open, without changing earlier decisions.

This next-session release is a conservative historical-research assumption, not a measured broker publication timestamp. The archive contains settled historical snapshots; it cannot reconstruct subsequent provider revisions or prove what a live client received at the time. A future live adapter must use actual receipt/confirmation times and must not expose unavailable data merely because the modeled clock says it should exist.

## Fixed macro seed and complete calendar

`provider-daily` requires an explicit `seedDate`, which must be identical across compared ranges. The history loader requests the same provider daily calendar from that date, regardless of backtest start. The seed should precede the evaluation interval by several complete weeks. It is an initialization choice, not a performance-tuning parameter.

The current comparison uses **2026-01-01**, the same daily-history boundary available to the six-month baseline. That is an experiment setting, not a universal epoch embedded in the library. The UI suggests this date; earlier evaluation ranges require an earlier seed and sufficient archived/provider history.

The dataset stores:

```json
{
  "macroPolicy": { "basis": "provider-daily", "seedDate": "2026-01-01" },
  "dailyCalendar": {
    "startDate": "2026-01-01",
    "endDate": "2026-10-30",
    "tradingDates": ["all actual trading dates in the declared calendar span"]
  }
}
```

The example list is explanatory; real datasets must supply every actual date. Every calendar trading date from the seed must have exactly one provider daily row, and every supplied intraday session must appear in the daily calendar. No weekday-based holiday guessing or missing-D fallback is introduced. Import preserves the declared calendar boundaries, including empty non-trading dates at the edges. The loader still requests two actual preceding minute sessions for Q/T/H warmup.

Fixed macro seeding guarantees identical D/W input and initialization for the same provider calendar snapshot. It does not mathematically guarantee that arbitrary recursive intraday indicators converge after two sessions. The audit therefore measures full-snapshot and flat-position decision differences as well, and reports any discrepancy rather than silently discarding it. Portfolio P&L over an overlap can still differ if the longer run entered the overlap with a position or different capital.

## Common versus CQS-specific ownership

- `packages/data/src/aggregation/publishedDailyHistory.ts` consolidates explicitly published daily bars into calendar weeks. The caller supplies the exchange's week-start function and publication times. It has no CQS setup or broker dependencies. Both baseline and v2 use this shared aggregation, avoiding two weekly OHLC implementations.
- `packages/data/src/cqs/macroHistory.ts` owns CQS's Indian session clock, seed/calendar validation and policy choice.
- `packages/ui/server/src/services/cqs/macroPolicy.ts` resolves the research configuration and v2 identifier. CLI/API/UI pass the same policy into the common loader and runner.
- `verifyRangeOverlap.ts` checks the same fixed macro stream with three later minute-start windows. The offline audit includes these results alongside fill/accounting checks.

No core replay interfaces or existing non-CQS strategy behavior changed. The old six-month replay, including diagnostics and equity, still reproduces exactly after the weekly aggregation refactor. This is a documented opt-in policy boundary between two intentional experiments, not an execution compatibility mode.

## Comparison on the frozen six-month sample

Both runs use May 1–October 30, 2026, with 125 evaluated sessions (May 4–October 30), 46,875 evaluated minutes, quantity 1, capital 100,000, slippage 0.0001 per fill and commission 1 per order.

| Metric | Baseline mixed | Provider daily |
|---|---:|---:|
| Closed positions | 318 | 294 |
| Net P&L | -2,250.22 | -1,771.04 |
| Win rate | 28.93% | 30.95% |
| Profit factor | 0.505 | 0.564 |
| Maximum drawdown | 2.35% | 1.91% |
| Daily Sharpe | -7.066 | -6.218 |
| Daily Sortino | -6.837 | -6.317 |
| Matched buy-and-hold P&L | -1,017.16 | -1,017.16 |
| Net P&L with 2x friction | -4,235.34 | -3,573.07 |

The observed difference is +479.18 model P&L. The new variant remains unprofitable and trails the matched benchmark on absolute and risk-adjusted returns. This is already inspected research data; it is not held-out confirmation or evidence that a policy was selected for superior returns. Policy selection follows the explicit data convention.

Verification:

- All 588 new-variant fills and 294 positions reconcile; the full saved-input result reproduces exactly.
- 920 snapshots match after removing later sessions and daily history at five checkpoints.
- Overlap starts June 17, July 31 and September 15 retain the January 1 seed. All **34,776** compared snapshots and flat-position decisions match, including Q/T/H, with zero differences on this dataset.
- Both six-month calculations use the existing archive with zero provider requests. No renewed broker login was required.
- Thirteen data tests, server feature workflows, server TypeScript validation and the client production build pass. Existing Sass/AnyChart/build-size warnings remain.

## Run from chat or CLI

```bash
npm run backtest:cqs -- --history-source cache \
  --macro-policy provider-daily --macro-seed 2026-01-01 \
  --start 2026-05-01 --end 2026-10-30 \
  --capital 100000 --quantity 1 --slippage 0.0001 \
  --commission-order 1 --commission-unit 0 \
  --output /tmp/cqs-provider-daily.json
```

For dates not archived yet, choose `kite` or `auto` with an authenticated account and historical-data access. An `--input` replay inherits the policy stored in the dataset unless explicitly overridden; a v2 input requires its complete calendar. Old saved files without a policy retain baseline semantics.

The API uses CQS parameters `macroPolicy: "provider-daily"` and `macroSeedDate: "2026-01-01"`. Seed and policy are saved in result research metadata together with the price basis and release convention.

## Manual UI check

Restart the UI server and refresh the client. Select CQS, set **Daily/weekly price policy** to `provider-daily`, keep **Fixed macro seed date** at `2026-01-01`, choose `cache`, and use May 1–October 30 with the settings above. Expected: 294 positions, -1,771.04 net P&L and the v2 identifier in the results. Switching back to `baseline-mixed` should reproduce 318 positions and -2,250.22. The seed field is hidden for the baseline.

No browser verification was performed. The next implementation step remains shared partial-position accounting followed by CQS's 50% T1 booking, under a separately documented execution design.
