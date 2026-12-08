# CQS strategy audit and implementation decisions

Date: October 31, 2026. Status: decisions implemented for the phase-one baseline; see the implementation progress and usage documents.
Source: user-supplied CQS automation blueprint and its embedded TypeScript code.
Companion documents: [roadmap](cqs_integration_roadmap.md), [shared architecture proposal](cqs_architecture_review.md).

## Assessment

CQS is computationally feasible with timestamped intraday OHLC history. Its proposed edge is unproven. Several reference-code details would produce materially misleading backtests if copied directly: ambiguous bar timing, undefined construction of multi-timeframe rows, internal position mutation, missing resets, invalid target geometry, and execution at already-observed prices.

The blueprint is a reference specification, not an instruction to copy its code or accept its accuracy claims. Decisions below are our explicit implementation choices under the user's authorization to resolve ambiguities. They are not claims about the original author's intent. Changes to core or existing shared behavior still require user review first.

## A. Mathematical and logical findings

| Finding | Consequence | Decision for version 1 |
|---|---|---|
| CQS R01/S01 and existing PivotTrend levels are algebraically equivalent before rounding | A second incompatible pivot formula is unnecessary | Add a pure reusable pivot-level utility; do not refactor the existing PivotTrend in this work without review. |
| PivotTrend output is not CQS secondary TREND | Reusing its numeric output as TREND would implement the wrong strategy | Implement persistent PTRD, TREND, six subtrends, zones and FLOW as separate typed outputs. |
| FLOW prose and reference code disagree; fallback can keep FLOW bullish while PTRD is bearish | Bearish setup eligibility depends on an undocumented initialization effect | Use a symmetric explicit rule below, versioned as a deviation. |
| Reference rounds pivot before computing other levels | Threshold comparisons can change near a boundary | Use full precision internally; round only presentation/executable prices. |
| Daily/hourly subtrends mostly alter hardcoded confidence; weekly state never gates entries | A five-timeframe calculation does not imply five filters | Compute diagnostics, but do not invent weekly/daily vetoes for v1. |
| Several named scenarios have no implementation | Completing them would invent entry logic | Defer Scenario B, gap-down defense/role reversal, and the unimplemented Scenario C reclaim branch. |
| Spring requires three stored bars and runs all session | It misses second-bar springs and admits unrelated afternoon patterns | Only session T bars 2 and 3 may trigger; see schedule and setup rules. |
| Opening classifier and history never reset | Yesterday's classification can determine today's trades | Reset session-derived state at each valid exchange session; retain confirmed timeframe history separately. |
| Exit code updates the post-target-one trail without preserving the previous extreme | A supposed tightening trail can loosen | Always include the previous stop when taking max for longs or min for shorts. |
| Targets come from different timeframes without checking order | A long may enter above a target or hit target two before target one | Require valid directional geometry; skip and log invalid candidates, never silently reorder levels. |
| A signal mutates activePosition before a fill | Repeated evaluation, REST validation or rejected orders desynchronize state | Decisions are pure; the execution ledger owns filled positions and management state. |
| Fixed buffers and confidence percentages have no calibration evidence | No justified 80–90% expected accuracy, and point buffers are instrument-specific | Keep point defaults for NIFTY as versioned parameters; remove numerical confidence from decision-making. |

### Verified pivot identity

With `P = (H + L + C) / 3`, `C + H - P = 2P - L` and `C + L - P = 2P - H`.
An exact-rational arithmetic check covered three asymmetric OHLC examples. Example H=120, L=90, C=111 gives P=107, R01=124, S01=94. R02/S02 use P plus/minus H-L.

For valid OHLC, the levels are ordered S01 <= P <= R01, but the current market may already be outside any proposed target. Formula correctness therefore does not establish trade validity.

### FLOW decision

Process in this priority order:
1. Close > R01: +1. Close < S01: -1.
2. With previous levels, rising S01 and (PTRD=+1 or close >= P): +1.
3. Otherwise, falling R01 and (PTRD=-1 or close < P): -1.
4. Otherwise retain previous FLOW; bootstrap to PTRD when no previous FLOW exists.

Both band tests can qualify in an contracting range; bullish priority is explicit and will have a fixture. This follows the prose more closely than the asymmetric code, but remains a design choice, not a validated predictive signal. No neutral FLOW value is added.

PTRD carries forward inside the band. On the first valid state it is seeded from close versus pivot (equality bullish). A state requires a real previous candle; no fabricated OHLC. TREND and location follow the documented inequalities. Equality with R01 is location 4 without necessarily flipping PTRD; equality with S01 is location 2 without a bearish flip. This is intentional.

## B. Session and multi-timeframe timing

Use Asia/Kolkata exchange time for boundaries, UTC milliseconds for storage, and half-open intervals `[start, end)`. A close label `09:15:59` means data through that minute; its availability boundary is 09:16, not 09:15.

| Stream | Version-1 schedule |
|---|---|
| Source | Validated 1-minute bars for a normal 09:15–15:30 session. |
| Q | First short bar 09:15–09:16; then 09:16–09:18, 09:18–09:20, ..., 15:28–15:30. |
| T | First short bar 09:15–09:20; then 09:20–09:30, ..., 15:20–15:30. |
| H | 09:15–10:00; 10:00–11:00 through 14:00–15:00; final 15:00–15:30. |
| D/W | Verified exchange sessions and exchange weeks; exclude incomplete future sessions/weeks from prior-period levels. |

This resolves the blueprint's Q close labels without shifting them: 1 + 187*2 = 375 minutes, giving 188 Q bars, 38 T bars and 7 H bars. An executable arithmetic check verified contiguous coverage and that every T/H close coincides with a Q close. This schedule is our chosen interpretation, not an independently verified Excel match.

Opening H levels use the preceding actual session's 15:00–15:30 OHLC. At 10:00 they reset from the completed 09:15–10:00 block. Do not replace this with an arbitrary provider 60-minute candle.

### Levels, states and touches are separate objects

- Active levels use the previous completed period and remain frozen until the next period boundary.
- Confirmed PTRD/TREND/FLOW/subtrend update only on their own timeframe closes. T/Q synchronization uses the latest confirmed T and Q states available at evaluation time.
- The just-closed Q decision uses its own confirmed state levels (from the preceding Q candle). It never compares its close against newly derived next-Q levels, which would make a Q breakout impossible.
- Current location and touch tests use the latest observed Q close and as-of OHLC only. H touch range is the active hour's observed range; T touch range is the just-completed/latest completed T bar. Do not pretend an empty newly opened H bar has already traded its future range.
- At a common boundary: finish bars and publish confirmed states, roll active levels, then evaluate Q using only observations through that boundary. A freshly opened H has no high/low; the T touch alternative can still qualify. Exact-boundary fixtures will enforce this ordering.
- W/D/H confirmed-state use is a conservative clarification of the attachment's unspecified row builder. It is a deliberate difference from any implementation using provisional higher-timeframe pointer flips. Reconstructed as-of provisional states can be studied in phase two as a separate variant.
- Preserve the state/levels used for a completed T bar alongside it; do not recalculate its pointer against the following T bar's levels.

One-minute OHLC cannot reveal tick order within a minute. Two-minute OHLC cannot be split to reconstruct misaligned one-minute/hourly windows. Missing source minutes are not zero-range candles: reject an affected evaluation and flag coverage; if a position is active, mark the affected session/run invalid for headline performance rather than assuming no stop was hit.

Complete older D/W history can seed macro levels; source consistency must be checked against aggregated intraday bars. Historical daily prices cannot reconstruct intraday setups. Current repository intraday fetch logic uses a moving recent window (1m: seven days) instead of the requested range, so six-month intraday coverage is a separate data requirement, not an existing capability.

## C. Entry and exit decisions for the backtestable baseline

Version identifier: `cqs-v1-no-partials-confirmed`. All deviations are included in saved run metadata.

- Use NIFTY underlying-point research first. Bullish means positive underlying exposure; bearish means negative underlying exposure. These are not executable spot-index orders or option-premium returns. Do not call a bearish signal a sold put.
- Retain the seven entry paths actually specified, with the reference module priority. Opening A/C only apply to Q evaluations after 09:20 and strictly before 10:00; the first 09:20 evaluation is eligible.
- Classify opening A/B/C once from the actual session opening price against opening H levels. Boundary equality is inside the band. Classification remains unchanged until next session.
- Count the 09:15–09:20 T bar as session bar 1. On T bar 2 or 3 close, a prior eligible T bar must sweep below the frozen opening HS01 and the triggering T bar must close above it with bullish Q pointer. Stops use the minimum observed low in the participating bars. Other setups retain their own reference sync conditions; do not impose global sync on the spring.
- Missing scenario branches remain disabled, with a reason in the setup catalogue. In particular, an inside-range opening can still trigger other defined setups; it receives no invented Scenario B rule.
- No pyramiding or same-decision reversal. Evaluate at most one entry candidate per Q event; once the highest-priority predicate matches, invalid risk geometry means no entry on that event, not a hidden switch to a lower-priority setup. Record the rejection reason.
- Require stop < entry < target1 <= target2 for longs, and stop > entry > target1 >= target2 for shorts, using the effective initial stop and again checking at the proposed executable entry price. If the next opening price plus adverse slippage invalidates a pending entry, cancel it; do not use later bar data to make the decision.
- Freeze initial stop and target prices from the accepted setup; never shift targets later to manufacture a win.
- Keep the reference point defaults as named CQS parameters: buffer 15, touch tolerance 10, minimum breakout room 25, trailing activation distance 20. Do not optimize these on the first evaluation sample.

### Executable timing

Version 1 uses two clocks: Q closes for decisions and one-minute bars for execution replay.

- Market entries and Q-close exits execute at the next available one-minute open with adverse slippage. Pending entries expire at session end and do not carry across missing-data gaps or sessions.
- Initial protective stops and previously confirmed trail levels are active after a fill. If a later minute opens beyond a stop, fill at that worse opening price plus adverse slippage; otherwise a stop crossed by that minute's range fills at the stop plus adverse slippage. On the entry minute, an already-defined protective stop may trigger after the opening fill.
- Newly calculated trails only become active for the following minute. Never use that newly calculated stop to fill retrospectively inside the minute which produced it.
- Targets remain Q-close conditions, not resting intrabar limit orders. Existing active stop executions occur before any decision derived from that minute's eventual close. A pending Q market exit takes precedence at the next minute open; if price is also beyond a protective stop, execute once and retain both trigger flags, with stop as the reported primary reason.
- At Q evaluation, exit priority remains stop breach, synchronized flip, target2, target1 management, then normal trailing. A newly calculated trail already beyond price schedules an exit; it does not grant a retrospective stop-price fill.
- For phase one, target1 tightens the trail toward entry/T/Q levels but books no quantity. Keep the whole position until target2, stop or flip. Trails are monotonic and can never loosen. This deliberately differs from the reference 50% scale-out; performance is labelled accordingly.
- Default intraday policy: no new entry decisions at/after 15:00; schedule square-off at 15:28 to execute on the 15:28 minute open. This is a predetermined exit time known before the bar, not a decision based on that minute's close. Do not open overnight. Special sessions are rejected until an explicit calendar schedule exists.
- If a dataset ends without the scheduled exit observation, do not invent a close fill: retain the marked open position in diagnostics and mark the run incomplete. No entry on the final sample observation when a following fill cannot be observed.

Protective range-based stops are a deliberate departure from the attachment's close-only stop checks. They model the stated intent of a hard stop. Their prices remain assumptions at one-minute resolution, not guaranteed fills. Gap/slippage stress results accompany the base run.

## D. Research validity

- Quoted 78–90% probabilities are unverified labels and are excluded from measured confidence. Seven correlated setups do not constitute seven independent edges.
- Report net points, per-trade points, exposure, long/short and setup breakdowns, win/loss sizes, profit factor, drawdown and duration. Monetary/percentage/Sharpe/Sortino reports require an explicit constant capital, quantity/multiplier and comparable daily marked equity, never capital inferred from the final future price.
- Nonzero adverse slippage and explicit configurable execution costs are required for research reports, with sensitivity runs; exact executable-instrument broker/tax schedules must be verified before claiming net derivative returns. No cost-free headline default and no invented tax rate applied to an untradeable index.
- Compare with NIFTY buy-and-hold over the same coverage using consistent capital/notional; distinguish diagnostic point comparisons from investable performance. Apply absolute-return and risk-adjusted benchmark checks before any viability claim, and report all metrics even if the strategy fails them.
- Freeze the first parameter set before inspection; use untouched later data and regime-diverse samples. Optimization, ATR-normalized buffers, macro filters and any accuracy calibration belong in phase two with walk-forward and parameter-stability checks.
- No claim of profitable feasibility follows from implementing the formulas. A negative or inconclusive result is a valid outcome.

## E. Validation required before a real backtest

- Exact math and inequality fixtures; neutral/carry cases; all six subtrends and symmetric FLOW cases.
- Clock fixtures around 09:16, 09:20, 09:30, 10:00, 15:00, 15:28 and 15:30, plus weekends, holidays and the previous final half-hour.
- Prefix invariance: appending future observations must not change past decisions. Repeated evaluation must be identical and must not mutate a filled position.
- One synthetic fixture per entry and exclusion, precedence conflicts, skipped geometry, session reset and T/Q event ordering.
- Hand-reconciled long/short fills, entry-minute stop, gap stop, stop versus pending exit, T1 trail update, costs, predetermined square-off and truncated data.
- A small real-data session audit before any larger run, with data provenance, coverage, rule version and execution settings saved beside the result.

## Primary-source references

These support engineering conventions, not CQS's profitability or the author's intended rules. Our specific schedules, cutoffs and baseline simplifications remain explicit design choices.

- [Backtrader order execution](https://www.backtrader.com/docu/order-creation-execution/order-creation-execution/): market orders generated after a bar are modelled at a following open; stop processing distinguishes gap openings and intrabar crossings.
- [TradingView repainting](https://www.tradingview.com/pine-script-docs/concepts/repainting/): unconfirmed higher-timeframe values can differ between historical and realtime execution. We choose confirmed trend states for v1 and explicitly separate current observed ranges.
- [QuantConnect calendar consolidators](https://www.quantconnect.com/docs/v2/writing-algorithms/consolidating-data/consolidator-types/calendar-consolidators): custom period boundaries are defined in exchange time. We use a CQS-specific boundary policy over a reusable aggregator.
