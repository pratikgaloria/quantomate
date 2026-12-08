# CQS AFL cycle

`calculateCQSAflCycle` takes completed candles for one timeframe. Row `i`
describes the state after `i` completed candles, available to the next period.
The cycle exposes prior pivots, three-bar bands, the primary pointer,
secondary trend, location, flow, subtrend, and shifted reversal.

Warmup values and undefined locations are represented by missing values.
The replay derives each timeframe independently and restricts the currently
forming ten-minute candle to observations through the decision time.
