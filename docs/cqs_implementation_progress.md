# CQS phase-one implementation progress

Branch: `cqs-phase-1`. Date: October 31, 2026.
Status: backend, CLI and UI integration implemented; manual browser verification pending with the user.

## Implemented architecture

- Core `replay/`: bounded market history, immutable strategy/position boundaries, pending orders, next-open fills, adverse slippage, commissions, protective stops, gap handling, scheduled session exits and one reconciled cash/equity ledger.
- Library `indicators/cqs/`: typed PTRD, secondary TREND, location, FLOW and subtrend; full-precision reusable pivot levels and a batch/chronological update shared by callers.
- Library `strategies/cqs/`: CQS session boundary policy, seven explicit setup paths with priority and risk-envelope validation, stateless stop/flip/target management and monotonic trailing. T1 updates the stop once without reducing quantity; subsequent decisions return to normal trailing.
- Data `aggregation/` and `cqs/`: source coverage/chronology validation, short opening bars, developing ranges versus completed candles, confirmed-state timelines, previous-session opening seed, daily/week warmup and as-of snapshots.
- Server `services/cqs/`: explicit provider-range fetching or imported datasets, a common runner used by CLI/API, cost sensitivity, benchmark and daily risk metrics. No legacy cache or database-schema changes.
- UI: CQS backtest catalogue/configuration, fixed Q decision interval, methodology/coverage notice, model-currency formatting and reconciled quantity/fee-aware trade displays. CQS is excluded from unsupported daily screening and live-bot configuration.

The new core has no CQS-specific or legacy compatibility branches. Stops and entry bounds are optional execution controls, while CQS requires both. Existing strategies still use their current execution path until deliberate migration; [migration requirements](replay_migration_guide.md) explain the differences rather than hiding them behind mode switches.

## Verification

- Core: 14 tests; library: 32 tests; data: 7 tests. All 53 pass across nine suites.
- Server's existing date-resolution checks and new synthetic end-to-end CQS workflow pass. The latter exercises real setup/fill/exit transitions, cash/fee reconciliation, determinism, future-prefix invariance and missing-minute rejection.
- Shared UI position calculation checked for actual quantity, both commissions, short direction and model currency.
- Core/library/data builds, UI server/Trade/MCP type checks and client production build pass. The client build retains existing Sass/AnyChart/bundle-size warnings.
- No browser was opened. The [manual UI checklist](cqs_phase1_usage.md#ui--manual-verification-requested) is the outstanding acceptance step.

## Real-data sanity sample

- Source: Yahoo Finance, saved with daily and minute warmup, explicit normal-session dates and retrieval provenance.
- Evaluated range: October 28–30, 2026; three complete sessions; 1,125 evaluated minute candles (additional warmup stored in the input).
- Model: INR 100,000 capital; one underlying-point unit; 0.01% adverse slippage; INR 1 assumed commission per executed order; no per-unit commission.
- Nine closed positions; four wins/five losses; net model P&L -39.23558737; INR 18 commissions and 41.17048320 slippage embedded in fills. These are implementation-validation results, not evidence of strategy viability.
- All 18 fills audited against source openings or active stop levels; saved input reproduces the full report offline. Baseline and doubled-friction results are included in the saved output.
- Daily provider versus reconstructed minute OHLC differences were recorded (maximum observed discrepancy: 1.25 points over supplied sample/warmup sessions). The chosen price basis is explicit: reconstructed daily OHLC on dates with complete minute data, provider daily OHLC for older warmup.

## Data limitations and deferred scope

The earlier read-only database audit found only daily NIFTY rows under the checked IDs. A new range-based provider/import path supplies intraday data; no remote fetch result was silently stored into that database.

Provider availability still bounds historical minute research. Six-month CQS runs need a verified archive/import; daily data cannot substitute for missing minutes. Imported files carry their calendar/provenance. The schedule helper is not a holiday/special-session authority, and incomplete normal sessions are rejected.

The first variant remains `cqs-v1-no-partials-confirmed`. Partial booking, derivative contracts/margin, overnight holding, new setup definitions, optimization and live activation remain phase two.

## Reproduction and acceptance

See [usage and dataset format](cqs_phase1_usage.md). CLI saves both result and source-input files, so reruns can avoid network access. The API/UI use the same runner. Browser-local chart time is explicitly distinguished from exchange decision time.

Once the user checks the UI workflow, phase-one acceptance can be marked complete; no additional core-design approval is pending for the implemented R1.

## Historical-data follow-up

Added a shared provider-partitioned file archive and missing-range downloader with an
injected calendar policy; strict historical-only Kite/Yahoo adapters; explicit
Auto/Kite/Yahoo/Cache selection in CLI/API/UI; and a verified-dataset import command.
The existing global provider, database schema and trading paths are unchanged.

Six-month synthetic coverage (133 sessions, 49,875 candles) passes with nine initial
requests and zero requests/login on cache-only repeat. The original real three-day
result is also reproduced through the new persistent archive. The real six-month Kite backtest and exact cache-only reproduction passed after user reconnection on November 7, 2026.
See [historical-data operations and verification](cqs_history_data.md).

Historical follow-up checks: eleven data tests and 32 library tests and all server workflows passed;
server/Trade/MCP type checks and client production build passed. The real May–October Kite run completed with 125 evaluated sessions and 318 positions; net point-model P&L was -2,250.21672488 at quantity 1.
Cached October report and chart data match the original exactly with zero
provider requests. No core execution or entry/exit rules changed. A shared library calendar predicate now admits the NSE-confirmed full-length February 1, 2026 Budget Sunday, correcting the daily warmup failure. Unknown weekend sessions still fail. The full six-month report, chart data and research payload also match exactly on cache-only repeat with zero provider requests.

## Frozen baseline audit — November 7

Added an offline `backtest:cqs:audit` command, a reusable descriptive replay-trade summary, and CQS-specific source-fill, geometry and prefix checks. All 636 fills and 318 positions reconcile; 920 snapshots match at five session-prefix checkpoints. The command reproduces the frozen replay before evaluating independent fill/accounting checks. The feature workflow tests saved JSON and rejects an altered fill.

All six months lose after costs. Recorded costs account for 2,139.65 of the 2,250.22 loss; adding them back on the same fills still leaves -110.56. The audit identifies 59 rapid repeat entries, 1,684 invalid-geometry decisions and legitimate official-daily versus final-minute close differences. These findings do not by themselves justify disabling a setup or changing exits.

See [the full baseline review and phase-two sequence](cqs_baseline_review.md). No core API, strategy defaults, execution rules or live behavior changed.

## Provider-daily macro variant — November 8

Implemented `cqs-v2-no-partials-provider-daily` with provider D/W OHLC, conservative next-session release, explicit fixed seed and complete daily calendar. Shared weekly consolidation takes published bars and an exchange-week function; no core replay or non-CQS strategy changes. CLI/API/UI expose the policy and record its metadata. Baseline saved replay remains exact.

The real six-month cache-only run produces 294 positions and -1,771.03667618 net model P&L, with exact saved-input reproduction. All 588 fills reconcile; 920 prefix snapshots and 34,776 overlapping-window snapshots/flat decisions match. Thirteen data tests, server feature workflows/type checks and client production build pass. See [policy, assumptions, comparison and manual UI steps](cqs_macro_price_policy.md).

## Shared partial exits and CQS v3 — November 8

Implemented quantity-stepped reductions in the opt-in core replay, accumulated position P&L/fees across exits, and preserved remaining-quantity equity. CQS v3 requests 50% T1 booking once, rounded down; stop/flip/T2 precedence and conservative provider-daily policy remain explicit. CLI/API/UI expose booking and step. Client summaries aggregate all legs; partial fills do not inflate position count.

The six-month quantity-1/step-0.5 point-model run has 294 closed positions, 69 partial fills and -1,800.66813476 net P&L versus v2 -1,771.03667618. All 657 fills and all client position totals reconcile; both frozen no-partial replay ledgers still reproduce exactly. Core 19 and library 34 tests, server/client feature checks, consumer type checks and client build pass. See [contract, full comparison, migration implications and manual UI checklist](cqs_partial_exits.md). No legacy execution or live broker changes were made.

## Fixed fresh-signal experiment — November 10

Added opt-in `entryTrigger: setup-edge` as a pure current/previous-Q condition check. Refactored existing priority/risk qualification into a CQS entry module without changing its formulas. No core replay, data-clock or live behavior changes. CLI/API/UI expose the trigger; persistent remains the default.

Six-month v4 (no partials): 289 positions, 578 fills, -1,715.02783671 net P&L versus v2 -1,771.03667618. V5 (half T1): 289 positions, 67 partial fills, 645 total fills, -1,751.31516669 versus v3 -1,800.66813476. Both suppress 16 flat decision events, remain negative and trail the benchmark.

Both complete saved results reproduce exactly; all source fills and 289 entry-edge conditions per variant reconcile. Prefix/overlap and client position accounting checks pass, and frozen v1/v2/v3 replay ledgers remain exact. Library 36 tests, server/client feature workflows, direct-consumer type checks and client build pass. See [fixed rules, caveats and manual UI checklist](cqs_entry_trigger_experiment.md).
