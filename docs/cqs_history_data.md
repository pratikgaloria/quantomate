# CQS historical data and local archive

The historical path now supports longer requests through Kite or a verified import. Availability still depends on the connected account's historical-data access and source coverage. It never fabricates missing minute candles.

## Choose a source

The Backtest form has **History source**:

- `auto`: first reuse a fully covered single-source archive. Otherwise prefer an available Kite connection; use Yahoo's recent window when Kite is unavailable and the missing minute dates are recent enough.
- `kite`: fetch missing archived history using the existing Zerodha session and API key. Cached Kite data needs no login to reuse; login is required for missing dates.
- `yahoo`: reuse saved Yahoo data and fetch missing recent minutes. The conservative configured remote minute window is the last seven calendar days; chunking does not extend retention. Older saved Yahoo history remains usable.
- `cache`: require all candles and the daily calendar to be stored already. Make no provider requests and require no broker login. Sources are not mixed to patch a gap.

For a longer UI test, reconnect Zerodha through the existing Trading page if necessary, restart the UI server after code changes, choose `kite` (or `auto`) and select the date range. The app does not open an authentication browser automatically in this path. During market hours, end at an earlier completed session.

Kite historical access requires the account's appropriate subscription/permissions. The official documentation describes [archived historical candles](https://kite.trade/docs/connect/v3/historical/) and [session authentication](https://kite.trade/docs/connect/v3/user/); a stored access token normally expires at 06:00 IST the next day. There is no retail refresh token available in the project's session model, so an expired connection requires manual login.

## Cache and request behavior

- Archive root: `.cache/market-history` under the repository, already ignored by Git. Override with `QUANTOMATE_HISTORY_ARCHIVE` when needed.
- Separate directories for source, canonical symbol, interval and date. No API keys or access tokens are saved there.
- Load the provider's daily calendar and 120-calendar-day macro warmup first. Select the two preceding actual trading sessions for minute warmup, rather than guessing a four-day offset across holidays.
- Request only missing ranges: conservative batches span at most 30 calendar days for Kite minute data and 180 for daily data. Complete existing days split ranges so they are not redownloaded.
- New Kite archive clients share a one-request-per-second queue per key in this process, below the documented [three historical requests per second](https://kite.trade/docs/connect/v3/exceptions/). This queue does not retrofit the separate legacy/live provider clients.
- Read failures retry at most three times after the initial attempt, with backoff. Authentication/permission/input failures do not repeatedly retry, launch login tabs or alter live broker state.
- Complete sessions are published atomically. If a later day fails validation, earlier saved days remain usable and the next attempt resumes from the missing dates.
- Complete files are immutable. A conflicting import/download is an explicit error; it does not overwrite an older complete snapshot or silently change a repeat backtest.
- Normal-session minutes must be opening-stamped, chronological and complete from 09:15 through 15:29 (375 candles). Observations outside `[09:15, 15:30)` are excluded without shifting timestamps. A closing-stamped feed still fails alignment rather than being silently reinterpreted.
- Empty daily records describe non-trading dates from a successful daily-calendar response, not placeholder OHLC. Weekdays are not assumed to be trading days. Non-normal sessions and incomplete minute coverage remain explicit errors.

The shared range/archive layer receives a calendar policy, so exchange date grouping, completion time, normalization and validation are separate from fetching/storage. This is reusable for future strategies and other exchanges with their own policies. Existing `DataService.provider`, legacy caches and database schema are unchanged.

## CLI

Download/backtest a longer range:

```bash
npm run backtest:cqs -- --history-source kite \
  --start 2026-05-01 --end 2026-10-30 \
  --capital 100000 --quantity 1 --slippage 0.0001 \
  --commission-order 1 --commission-unit 0 \
  --output /tmp/cqs-long.json
```

Repeat from saved candles without a current broker connection:

```bash
npm run backtest:cqs -- --history-source cache \
  --start 2026-05-01 --end 2026-10-30 \
  --capital 100000 --quantity 1 --slippage 0.0001 \
  --commission-order 1 --commission-unit 0 \
  --output /tmp/cqs-long-cached.json
```

Import a verified dataset in the [existing CQS input format](cqs_phase1_usage.md#imported-dataset-shape):

```bash
npm run history:import -- --input verified-data.json --source import
```

Use `--source yahoo` or `--source kite` only when the file's provenance identifies that provider. The default `import` partition stays separate. Import asserts that the supplied daily calendar covers the date span between its first and last daily candle; do not omit trading dates or disguise synthetic files as market history. Synthetic fixtures are rejected by the real archive importer.

`--input` on the backtest command remains a fully offline, per-file reproduction route and need not populate the shared archive. `history:import` is the explicit archive-publishing action.

## Verification status

- Six-month orchestration verified with 133 supplied synthetic sessions and 49,875 minute candles: bounded request batches and zero requests/login on cached repeat. This is infrastructure validation, not a real six-month strategy result.
- The saved real Yahoo sample (October 28–30, with October 26–27 minute warmup) was imported. One 15:30 out-of-session observation was excluded. Cache-only replay reproduces nine positions and -39.23558737 model net P&L without network or broker login.
- Import published 123 daily calendar dates plus five complete minute sessions. Dataset provenance and per-run hit/download counts identify source use.
- On November 7, 2026, after the user reconnected Zerodha, the real Kite run for May 1–October 30 completed: 125 evaluated sessions, 46,875 minutes, 318 closed positions, net P&L -2,250.21672488 on 100,000 capital and quantity 1. Slippage was 0.0001 per fill, commission 1 per order and 0 per unit. This is the underlying point model, not derivative P&L.
- Cache-only rerun matched the entire financial report, chart data and research results exactly (excluding cache provenance): 303 daily hits, 127 minute-session hits including warmup, zero provider requests.
- Corrected the calendar to admit the explicitly confirmed full-length February 1, 2026 Budget Sunday in macro warmup. The shared library calendar predicate is used by historical coverage and CQS scheduling; other weekend dates still fail. Source: [NSE circular CMTR/72349](https://nsearchives.nseindia.com/content/circulars/CMTR72349.pdf). Short or unconfirmed special sessions remain unsupported.

Final checks: eleven data-package tests and 32 library tests passed after the calendar correction. Both packages built successfully. Earlier server/Trade/MCP type checks and client production build passed. Real six-month and cache-only replays now pass; strategy profitability is a separate research question.
