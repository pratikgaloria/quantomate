# CQS AFL backtesting

On the Backtest page, choose **CQS** for NIFTY 50 (`^NSEI`). The default runs
Condition + Setups with all eight AFL presets enabled, unrestricted manual market
gates, and 20-point stop and daily probe settings. Select **Cache** to use archived
bars. October 26–30, 2026 is a verified sample when the Kite archive is available.

CQS confirms entries at the two-minute close and builds the current ten-minute
probe from observed one-minute bars. The replay checks stops and updates the
fixed-step trail at one-minute closes, fills at the next open, and closes open
positions at 15:20 IST. Historical AmiBroker exploration can evaluate expanded
higher-timeframe values earlier and fill at the signal bar close.

The market gate supports manual filters and a selected optimizer combination.
An optimizer selection uses one daily subtrend, daily location, hourly subtrend
and hourly flow code. Zero permits any value.

## Command line

```sh
npm run backtest:cqs -- \
  --start 2026-10-26 --end 2026-10-30 --history-source cache \
  --capital 100000 --quantity 1 --slippage 0.0001 \
  --commission-order 1 --commission-unit 0 --output /tmp/cqs-afl.json
```

Use `--afl-setup` with an AFL setup ID to isolate one setup. The optional
`--afl-buffer` and `--afl-zone-tolerance` flags override the point defaults.
Use `--macro-policy provider-daily --macro-seed YYYY-MM-DD` to fix the daily
price source and warmup start across runs.

The runner saves the exact input alongside the report. To validate a saved
result against its source candles, run
`npm run backtest:cqs:audit -- --input /tmp/cqs-afl.input.json --result /tmp/cqs-afl.json --output /tmp/cqs-afl-audit.json`.

## Imported dataset shape

```typescript
{
  minuteBars: Array<{
    timestamp: number; // UTC milliseconds at the start of the minute
    open: number; high: number; low: number; close: number; volume: number;
  }>;
  tradingDates: string[]; // YYYY-MM-DD, including intraday warmup
  dailyHistory: Array<{
    sessionDate: string;
    bar: { timestamp: number; open: number; high: number; low: number; close: number; volume: number };
  }>;
  startDate: string;
  endDate: string;
  provenance: { source: string; symbol: string; retrievedAt: string; calendar: string };
}
```

Supply complete normal sessions and the preceding intraday and daily history
required for the cycle calculations. See [archive and import setup](cqs_history_data.md).
