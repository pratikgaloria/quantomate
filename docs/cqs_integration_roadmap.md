# Chakravyuha Quant System integration roadmap

Updated: November 10, 2026. Status: phase-one implementation, real six-month replay and offline baseline audit complete; extended-range manual UI acceptance pending.
This two-phase plan supersedes the October 30 multi-stage roadmap.

## Decisions and review documents

- [Strategy workflow diagrams](cqs_workflow.md): overview, position management, entry priority and phase-one simplifications.
- [Implementation progress](cqs_implementation_progress.md): completed code, validation and local data coverage.
- [Frozen six-month baseline review](cqs_baseline_review.md): source-fill audit, setup/exit/cost attribution and phase-two priorities.
- [Strategy audit and chosen rules](cqs_strategy_audit.md): assumptions, feasibility, timing, logical corrections, execution and research limitations.
- [Shared architecture proposal](cqs_architecture_review.md): common versus CQS-specific ownership and changes requiring user review.

User instructions: resolve strategy ambiguities using engineering/quant judgment; first make a backtestable version, then consider enhancements. Document and wait for review before core/fundamental changes that might affect existing strategies.

## Phase 1 — Backtestable CQS baseline

Variant: `cqs-v1-no-partials-confirmed`. Underlying-point research on NIFTY, with nonzero configurable friction; not option-premium P&L or tradeable spot-index returns.

### 1. Logic and feasibility audit

- [x] Review supplied formulas and embedded engine against repository implementation.
- [x] Prove existing/CQS R01/S01 formula equivalence; distinguish pointer from secondary trend.
- [x] Resolve Q schedule as a one-minute opening bar plus 187 two-minute bars; verify all T/H closes align.
- [x] Record session resets, opening classification, spring ordinals, confirmed trend versus active levels, FLOW interpretation and missing setups.
- [x] Record valid target geometry, causal next-open fills, existing-level stop execution, monotonic trails, sizing/cost requirements and data limitations.
- [x] Define the intentional no-partial variant and its differences from the blueprint.
- [x] Turn decisions into worked OHLC/session fixtures with expected state, setup and fill outputs.

### 2. CQS library building blocks

- [x] Add pure pivot-level utility and typed CQS levels/state calculation without changing existing PivotTrend behavior.
- [x] Implement PTRD, secondary TREND, location, FLOW and subtrend outputs with explicit initialization/warmup.
- [x] Verify formula/equality boundaries, all state combinations, symmetric FLOW, full precision and future-prefix invariance.

### 3. Data preparation

- [x] Audit real 1-minute NIFTY history availability, provider timestamp conventions, prior-session final half-hour, and D/W warmup coverage.
- [x] Audit existing local candles for common NIFTY IDs: daily history only; intraday provider/import coverage still outstanding.
- [x] Add pure deterministic window aggregation with separate complete candles, developing observed ranges and missing-source diagnostics.
- [x] Implement the CQS Q/T/H boundary policy for explicitly supplied normal-session dates; validate exact windows and cross-weekend separation.
- [x] Assemble active-level/confirmed-state snapshots, previous-session opening seeds and D/W warmup with session-reset handling.
- [x] Propose/review shared range-fetching or routing changes before changing existing consumers; no silent provider interval fallback.
- [x] Validate boundaries and event order on fixtures and one complete real session.

### 4. Reusable execution support — review gate

- [x] Present concrete additive replay API, affected files/consumers and regression plan (architecture item R1).
- [x] Obtain user review before changing core/fundamentals.
- [x] Implement the reviewed opt-in replay/ledger: next-minute-open market fills, adverse friction, active protective stops, gap handling, pending orders and authoritative positions.
- [x] Keep legacy simulator routing, core PositionManager and existing strategies unchanged unless separately reviewed.
- [x] Reconcile long/short positions, explicit initial capital/quantity, costs, equity and scheduled session exit against hand-calculated fixtures.

### 5. Strategy and backtest integration

- [x] Implement seven specified setup paths as testable library predicates, preserving explicit priority; leave unspecified scenarios disabled.
- [x] Implement session opening classification, eligible spring bars, Q/T sync, entry risk validation, stop/flip/target exits and tightening trails.
- [x] At T1 tighten the trail but book no quantity; retain 100% until T2/stop/flip. Save this variant explicitly in results.
- [x] Implement default no-new-entry cutoff 15:00 and pre-scheduled 15:28 square-off; no overnight positions in the baseline.
- [x] Make repeated evaluation deterministic; warmup cannot place orders or mutate filled position state.
- [x] Connect a reproducible chat-callable runner first, then register API/UI adapters and schemas against the same replay path.
- [x] Save parameters, rule/execution versions, data provenance/coverage, decisions, fill ledger and reconciled report.

### 6. Validation and first research result

- [x] Hand-check synthetic and a small real-data sample before broad backtesting.
- [x] Verify no future-data access, state replay equivalence, gaps, target geometry, order precedence, final-sample behavior and timezone independence.
- [x] Run relevant core/library/data/server/client checks and regression checks for existing strategies.
- [x] Report net points, exposure, costs, long/short and setup breakdowns, win/loss sizes, profit factor, drawdown/duration and capital-defined daily Sharpe/Sortino.
- [x] Compare against NIFTY buy-and-hold with consistent capital/notional and matched coverage; run slippage/cost sensitivity without tuning the initial parameters to the sample.

- [ ] User manually verifies the Backtest UI using [the acceptance checklist](cqs_phase1_usage.md#ui--manual-verification-requested). No browser automation is used.

Phase-one completion: a reproducible, causally valid backtest of the labelled simplified variant can be run from chat and the UI, with verified accounting and no unreviewed changes to existing strategy behavior. It does not establish profitability.

## Phase 2 — Fidelity and strategy enhancements

These are deferred, not prerequisites for the explicit phase-one variant. Evaluate each against the frozen baseline; an enhancement is not presumed to improve performance.

- [x] Audit the frozen six-month baseline before changing strategy rules: all fills, accounting, snapshot prefixes, setup/exit attribution and costs.
- [x] Implement opt-in provider-daily D/W policy, next-session release, fixed macro seed and overlapping-range checks. See [the macro policy and six-month comparison](cqs_macro_price_policy.md).
- [x] Implement shared partial-position accounting and quantity-step rounding, then opt-in CQS 50% T1 booking. [R3 backtest contract and comparison](cqs_partial_exits.md); actual derivative lots and live broker lifecycle remain deferred.
- [ ] Evaluate provisional as-of higher-timeframe states versus confirmed-state baseline without using final-period future values.
- [ ] Add missing opening/gap/reclaim scenarios only with a complete rule definition and independent fixtures.
- [x] Define and run one fixed valid-condition edge/rearm experiment against v2 and v3, preserving all previous replay ledgers. See [rules, comparison and validation](cqs_entry_trigger_experiment.md).
- [ ] Evaluate stricter physical fresh-touch rules, additional macro filters, volatility-normalized buffers and alternative holding/exit policies only as separately versioned experiments.
- [ ] Perform parameter-stability and regime tests, held-out evaluation and walk-forward validation; calibrate confidence only if evidence supports it.
- [ ] Add option/futures instrument histories, actual contract/expiry/strike selection, lot sizing, verified costs and retained-contract exits when derivative research is requested.
- [ ] Add paper/live adapters, custom-bar REST reconstruction, fill reconciliation, idempotence and restart recovery under a separately reviewed design.
- [ ] Consider migrating legacy/MCP paths to the shared replay and fixing legacy equity/accounting defects only after an impact review (R4).

## Validation recorded so far

- October 31: arithmetic schedule check passed: Q=188, T=38, H=7; 375 minutes covered; every T/H end is a Q boundary.
- October 31: three exact-rational OHLC checks passed for pivot formula identity.
- Primary-source execution/timing references are recorded in the audit. Core replay, CQS strategy/data preparation, API/CLI/UI integration and real-data replay are implemented; manual UI acceptance remains outstanding.

- October 31: all 53 core/library/data tests, server feature checks, direct-consumer type checks and client production build passed.
- October 31: three real Yahoo sessions (October 28–30) replayed with nine closed positions; full saved-input reproduction and source-fill audit passed. See implementation progress for assumptions and results.

## Historical-range follow-up

- [x] Add strict historical-only Kite and recent-Yahoo sources without mutating the live provider.
- [x] Add source-partitioned persistence, injected calendar validation and missing-range batch downloads.
- [x] Add retries/rate limits, resumable complete-day publication and conflict detection.
- [x] Add explicit source selection in CLI/API/UI and verified dataset archive import.
- [x] Verify six-month synthetic coverage and exact real cached replay without login/network.
- [x] After manual Zerodha reconnection, validate a real six-month Kite backtest and exact cache-only reproduction (November 7, 2026).

See [historical-data operations](cqs_history_data.md).
