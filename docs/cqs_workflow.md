# CQS strategy workflow for review

Design: October 31, 2026. Proposed phase-one variant: `cqs-v1-no-partials-confirmed`.
This describes the selected implementation, including explicit corrections and simplifications; it is not an exact reproduction of every branch in the supplied blueprint.

## End-to-end workflow

```mermaid
flowchart TD
    A["Load NIFTY 1-minute data<br/>and prior-session / daily / weekly history"] --> B{"Data and warmup valid?"}
    B -->|No| X["Report missing coverage<br/>Do not publish a valid backtest"]
    B -->|Yes| C["Prepare exchange-session frames<br/>Weekly · Daily · Hourly · 10-minute · 2-minute"]
    C --> D["Replay next minute<br/>Use only data available so far"]
    D --> E["Execute pending orders and active stops<br/>Scheduled square-off at 15:28 IST"]
    E --> F{"2-minute decision bar closed?"}
    F -->|No| N["Wait for next minute"]
    F -->|Yes| G["Update available levels and confirmed states<br/>Reset opening state on a new session"]
    G --> H{"Position open?"}
    H -->|Yes| M["Manage stop, flip, targets and trail<br/>See position workflow below"]
    H -->|No| I{"Entry window open?<br/>09:20 to before 15:00 IST"}
    I -->|No| N
    I -->|Yes| J["Check CQS setups in priority order<br/>Select the first matching setup"]
    J --> K{"Matching setup and valid<br/>stop / entry / target ordering?"}
    K -->|No| N
    K -->|Yes| L["Queue long or short entry<br/>Recheck risk levels at executable price"]
    L --> N
    M --> N
    N --> O{"More replay data?"}
    O -->|Yes| D
    O -->|No| P["Reconcile fills, equity and costs<br/>Report results or flag an incomplete run"]
```

Orders are filled in the execution step, not when a setup is detected. Entry and close-generated exit orders use the following available one-minute opening price with adverse slippage. Active protective stops are checked each minute, including between strategy decisions. A pending entry can be cancelled if its proposed fill invalidates the stop/target geometry.

The square-off is scheduled beforehand for 15:28; it does not wait for a signal from the 15:28 candle. New entries stop at 15:00. These are selected baseline settings, not rules supplied by the original author.

## Position management at a decision close

```mermaid
flowchart TD
    A["Open long or short position<br/>Earlier minute-level protective stops already processed"] --> B{"Effective stop breached<br/>or 10-minute and 2-minute<br/>pointers agree against position?"}
    B -->|Yes| E["Queue full exit<br/>Next available minute open"]
    B -->|No| C{"Final target T2 reached<br/>at decision close?"}
    C -->|Yes| E
    C -->|No| D{"First target T1 reached?"}
    D -->|Yes| F["Tighten stop toward entry / support / resistance<br/>Keep the entire quantity in phase one"]
    D -->|No| G["Apply normal trailing rule<br/>Only tighten; never loosen"]
    F --> H{"Proposed trail already<br/>beyond the observed price?"}
    G --> H
    H -->|Yes| E
    H -->|No| I["Keep holding<br/>Any updated trail activates next minute"]
```

A stop and target occurring within the same minute cannot be ordered from that minute's OHLC alone. The baseline avoids inventing a price path: protective stops use previously active levels; targets are evaluated only at decision closes. It never awards a retrospective fill at a newly calculated trail.

Long trades trail support upward; short trades trail resistance downward. A directional exit requires both confirmed T and Q pointers to oppose the position.

## Entry setup priority

Check predicates in this order. The first match owns the evaluation; if its risk geometry is invalid, skip the event rather than secretly switching to another setup.

| Priority | Setup | Direction | Main context |
|---|---|---|---|
| 1a | Opening A: hold above opening hourly resistance | Long | Opening classification above HR01; bullish T/Q sync; 09:20–before 10:00 |
| 1b | Opening C: breakdown below opening hourly support | Short | Opening classification below HS01; bearish T/Q sync; 09:20–before 10:00 |
| 2 | Early institutional spring | Long | Session T bar 2 or 3 reclaims opening HS01 after a sweep; bullish Q pointer |
| 3 | Daily resistance ceiling rejection | Short | Observed DR01 touch and bearish rejection confirmation |
| 4 | Daily support floor bounce | Long | Observed DS01 touch and bullish reversal confirmation |
| 5 | Hourly resistance breakout | Long | Bullish T/Q sync and room below daily resistance |
| 6 | Hourly rejection / breakdown | Short | Bearish hourly FLOW and bearish T/Q sync |

There is no blanket requirement for every timeframe to agree. Apply each setup's own confirmation conditions. Weekly states are diagnostic in the supplied rules and do not become an invented entry veto.

Opening Scenario B, gap-down defense/role reversal and the missing opening-C reclaim branch stay disabled until defined. An inside-range opening may still qualify for other specified setups.

## Timeframes and information available

| Frame | Selected schedule | Role |
|---|---|---|
| Weekly | Exchange week, prior completed history | Macro levels and diagnostics |
| Daily | Exchange trading session | Daily levels and reference states |
| Hourly | 09:15–10:00, then full hours, final 15:00–15:30 | Hourly gates and levels |
| T | 09:15–09:20, then clock-aligned 10-minute bars | Setup confirmation and trailing levels |
| Q | 09:15–09:16, then two-minute bars | Entry/management decision clock |

Times are Asia/Kolkata. Opening hourly levels use the previous actual trading session's final half-hour. At 10:00 they reset from the completed 09:15–10:00 block.

Keep these distinct: (1) active levels from prior completed OHLC, (2) states confirmed at their own timeframe closes, (3) current ranges observed only up to the replay time. A future completed day's high/low/close is never available earlier in that day.

## What the two phases mean

| Phase one: backtestable baseline | Phase two: later fidelity / enhancements |
|---|---|
| Seven specified entry paths | Additional missing setups after definition |
| Initial stops, tightening trail, synchronized flip exits | Alternative filters / state timing as measured experiments |
| T1 tightens stop; 100% remains until T2/stop/flip | T1 books 50%; manage remaining quantity |
| Underlying-point research with explicit friction | Actual option/futures price and contract modelling |
| Reproducible fills, coverage checks and reporting | Paper/live order lifecycle and recovery |

The baseline's performance must not be presented as the original strategy's 50% scale-out performance. Buying a PE is also distinct from a short position in the underlying; phase one reports the latter as a research abstraction.

## Architecture boundary

Reusable components own data validation, session aggregation, time availability, order replay, costs and accounting. CQS-specific components own state semantics, setup predicates, priorities, target choice and trailing rules. Core/shared behavior changes remain subject to the review gate in [the architecture proposal](cqs_architecture_review.md).

Related: [strategy audit](cqs_strategy_audit.md), [two-phase roadmap](cqs_integration_roadmap.md).

## Implementation status

The phase-one flow above is now implemented in shared replay plus CQS library/data
modules. The just-closed Q candle is evaluated against its own preceding-candle
levels; next-Q levels are kept separate. T1 tightens once, then normal trailing
continues without a partial quantity change. See [usage and manual UI acceptance](cqs_phase1_usage.md).
