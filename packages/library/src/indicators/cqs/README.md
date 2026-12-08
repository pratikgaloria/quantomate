# CQS confirmed indicators

`CQSStateIndicator` returns one structured state per input candle. The first
value is `undefined` because there is no previous candle to generate levels.
The input must be chronological, completed OHLC candles of one timeframe.
This indicator does not infer session schedules or merge timeframes.

```typescript
import { BarSeries } from '@quantomate/core';
import { CQSStateIndicator, calculateCQSState, calculatePivotLevels } from '@quantomate/library';

const states = new CQSStateIndicator().calculate(new BarSeries(completedBars));
const latestState = states.at(-1);

// The same pure update is available to chronological replay callers.
const nextState = calculateCQSState(previousBar, completedBar, previousState);
const activeLevels = calculatePivotLevels(completedBar);
```

The completed candle's state uses levels from its preceding candle. Levels for
the *next* active candle come from `calculatePivotLevels(completedBar)`. Keep
those objects distinct; relabelling next-period levels as the completed candle's
levels changes historical breakout decisions.

Prices stay at full precision. PTRD is persistent, secondary TREND can be neutral,
and FLOW uses the version-one interpretation documented in
[`docs/cqs_strategy_audit.md`](../../../../../docs/cqs_strategy_audit.md).

`calculateCQSState` copies current prices and never mutates its inputs. The caller
must provide the immediately preceding confirmed state; omitting it deliberately
bootstraps a new state rather than reconstructing unknown history.
