# Session-window OHLC aggregation

`aggregateBars` is an opt-in pure helper; it does not fetch prices, choose a
provider, write a cache or infer trading dates. Supply chronological, unique,
opening-stamped bars and ordered non-overlapping UTC windows. The caller's
session/calendar policy determines those windows.

```typescript
import { aggregateBars } from '@quantomate/data';
import { createCQSSessionSchedule } from '@quantomate/library';

// The caller must establish that this is a normal trading session, not a holiday.
const session = createCQSSessionSchedule('2026-10-30');
const windows = aggregateBars({
  sourceBars: minuteBars,
  windows: session.hourly,
  sourceIntervalMs: 60_000,
  asOf: replayTimestamp,
});
```

- Only source candles that have completed by `asOf` contribute to output.
- `availableAt` is the window end. Only `coverage: 'complete'` publishes `bar`.
- `observedBar` is provisional as-of OHLC; it must not seed confirmed indicators.
- Missing elapsed source slots are counted. An incomplete window does not become
  a zero-range synthetic candle.
- A window keeps the existing core convention: its `bar.timestamp` is its start.
  Availability is separate, so no existing timestamp contract changes.
- Non-overlapping windows may have gaps between sessions. Overnight/weekend
  minutes outside those windows are not incorrectly counted as missing data.

For replay performance, prepare completed windows once and expose them only at
`availableAt`; request developing ranges only when needed. Do not recompute the
entire historical aggregation on every minute of a large replay.

`consolidatePublishedWeeks` accepts chronological daily bars with explicit publication times and a caller-supplied exchange week-start function. It drops the first potentially partial week and never publishes a week before its end or any constituent publication time. This keeps price aggregation reusable while publication/calendar decisions remain with the caller.
