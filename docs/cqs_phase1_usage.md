# Historical CQS Phase 1 notes

Phase 1 is archived on the `cqs-phase-1` branch. See the [current AFL guide](cqs_afl_usage.md) for the strategy on `main`.

Variant: `cqs-v1-no-partials-confirmed`. NIFTY underlying-point research; not an option-premium or futures-margin backtest. Quantity 1 means an assumed INR 1 change in model equity per index point. Fees and slippage are assumptions, not a verified broker tariff.

## Build and run from chat/terminal

From the repository root:

```bash
npm run build -w @quantomate/core
npm run build -w @quantomate/library
npm run build -w @quantomate/data

npm run backtest:cqs -- \
  --start 2026-10-28 --end 2026-10-30 \
  --capital 100000 --quantity 1 --slippage 0.0001 \
  --commission-order 1 --commission-unit 0 \
  --output /tmp/cqs-result.json
```

The runner uses explicit source selection and a persistent provider-partitioned archive, independently of the legacy moving-window cache. The UI/CLI default is `auto`; use `--history-source kite` for archived downloads and `--history-source cache` for saved data only. See [historical data setup](cqs_history_data.md). The provider must have the requested minute range and preceding sessions; an unavailable range is an error, never substituted with daily/5-minute data. The October 28–30 sample was verified during development, but future availability is not guaranteed.

Two files are saved: the full result and `/tmp/cqs-result.input.json` with source data/provenance. Replay that saved input without network access:

```bash
npm run backtest:cqs -- \
  --input /tmp/cqs-result.input.json \
  --start 2026-10-28 --end 2026-10-30 \
  --capital 100000 --quantity 1 --slippage 0.0001 \
  --commission-order 1 --commission-unit 0 \
  --output /tmp/cqs-replayed.json
```

`--direction` accepts `both` (default), `long` or `short`. The result includes execution settings, source provenance, coverage, decision/order diagnostics, fill ledger, reconciled equity, setup/direction breakdowns, a matched buy-and-hold benchmark and doubled-friction sensitivity. Annualized ratios are null when insufficient/undefined, rather than fabricated zero or infinity. Three days of ratios are not evidence of viability.

## Imported dataset shape

```typescript
{
  minuteBars: Array<{
    timestamp: number; // UTC milliseconds, candle OPEN
    open: number; high: number; low: number; close: number; volume: number;
  }>;
  tradingDates: string[]; // chronological, unique YYYY-MM-DD normal exchange sessions, including warmup
  dailyHistory: Array<{
    sessionDate: string;
    bar: { timestamp: number; open: number; high: number; low: number; close: number; volume: number };
  }>;
  startDate: string;
  endDate: string;
  provenance: { source: string; symbol: string; retrievedAt: string; calendar: string };
}
```

Supply complete 375-minute normal sessions, at least one complete preceding intraday session and several completed weeks of daily warmup. The first supplied macro week is conservatively discarded as potentially partial. Daily history under the same dates is reconciled against minute aggregation; the result records the maximum discrepancy and explicitly chooses intraday-reconstructed OHLC for those dates. Do not label imported synthetic fixtures as real market history.

The calendar must be explicit. The new archive loader uses the selected provider’s daily calendar and two preceding actual trading sessions for minute warmup. The session helper excludes ordinary weekends but is not a holiday/special-session authority. A missing expected minute invalidates the session. Special sessions require a separate policy before inclusion. Six-month intraday research requires a verified provider archive/import; the local database currently has only daily NIFTY history under the audited IDs.

## UI — manual verification requested

Start the normal UI with `npm run ui`; open the Backtest page yourself. No automated browser inspection was performed.

1. Select **CQS (Phase 1)**. Confirm symbol `^NSEI`, fixed 2-minute decisions, a recent custom range, capital/quantity/friction fields and the CQS description.
2. Run a short supported range (the development sample is October 28–30, 2026). Confirm the methodology/coverage notice and INR model amounts.
3. Check trade history P&L/cumulative value against the metric cards and ending equity. Select a trade and verify chart highlighting. The price chart uses minute candles; trade decisions are every Q close. Chart timestamps are browser-local; decision times are Asia/Kolkata.
4. Change quantity/cost assumptions and verify results update; an unfundable quantity should produce an explicit validation error.
5. Request unavailable minute history and verify the coverage error instead of a misleading zero-trade success.
6. Switch to an existing strategy and verify its parameters/interval selection still work. CQS should not appear in the daily Screener or live/custom-bot catalogue.

Full stop/target/flip reasons and setup IDs remain in the saved replay ledger. The legacy trade UI groups exit reasons into stop-loss, take-profit and strategy labels.

## Deferred

Target one tightens the stop without selling quantity. Partial booking, derivatives, overnight holding and live/paper activation remain phase two. Existing strategies have a separate [migration guide](replay_migration_guide.md); their legacy engines are not silently emulated inside shared replay.

## Longer ranges

Choose the UI's History source or CLI `--history-source auto|kite|yahoo|cache`.
[Kite setup, cache behavior and import instructions](cqs_history_data.md) describe the
new source/archive path. An expired session, missing entitlement or genuinely incomplete
market data remains an explicit error rather than a zero-trade success.

## Offline baseline audit

Run `npm run backtest:cqs:audit -- --input dataset.json --result result.json --output audit.json` to reproduce a saved replay, verify source fills/accounting and summarize setup, month, exit and cost attribution without network access. See [the six-month baseline review](cqs_baseline_review.md) for findings and interpretation limits.

## Provider-daily research variant

The default remains the frozen phase-one baseline. Use `--macro-policy provider-daily --macro-seed YYYY-MM-DD` for the separately identified v2 policy. It requires a complete provider daily calendar, releases daily/weekly values conservatively and fixes macro initialization across range changes. See [policy, examples, results and manual UI checks](cqs_macro_price_policy.md).

## Optional T1 partial booking

With `provider-daily`, select `--target1-booking half --quantity-step N` for v3. The position must contain at least two steps; quantity 1 with step 0.5 is valid only as a divisible underlying point model. Defaults remain no partials. See [execution semantics, six-month comparison and manual UI verification](cqs_partial_exits.md).

## Optional fresh-signal experiment

On `provider-daily`, use `--entry-trigger setup-edge` (API/UI: `entryTrigger`) to require a newly valid setup. Persistent remains the default. This is a valid-condition edge rule, not a requirement for a fresh physical pivot touch. See [fixed semantics, six-month comparisons and manual UI checks](cqs_entry_trigger_experiment.md).
