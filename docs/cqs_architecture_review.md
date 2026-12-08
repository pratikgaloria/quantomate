# CQS shared architecture and review boundary

Updated: November 8, 2026. Status: R1 and the backtesting subset of R3 implemented. The user authorized useful core improvements and subsequently instructed proceeding with shared partial exits; later strategy migrations are documented.
User requirement: document and wait for review before implementing changes to core/fundamentals that might affect other strategies.

## Ownership

| Reusable capability | Proposed location | Strategy-specific input |
|---|---|---|
| Pure pivot-level arithmetic with structured outputs | New library utility/indicator | CQS names and additional state mapping |
| Session/calendar boundaries, aggregation and available-at metadata | New opt-in `@quantomate/data` module | CQS Q/T/H boundary schedule |
| OHLC validation, missing-period coverage, provenance and exact ranges | New opt-in data preparation APIs | Symbol and required warmup/frames |
| Causal event replay, next-open fills, adverse costs, existing-level protective stops, position/equity ledger | New opt-in `@quantomate/core` research replay module, subject to review | CQS entry/exit decisions and management levels |
| Run metadata, trade identifiers, accounting and reports | Replay/report APIs and UI adapters, subject to review where shared | Setup labels and CQS diagnostic levels |
| CQS PTRD/TREND/FLOW/subtrend/location rules | `@quantomate/library` CQS indicators | Entirely CQS logic; pivot arithmetic alone is generic |
| Setup predicates, priorities, opening classifier, spring ordinals, target choices and trailing rules | `@quantomate/library` CQS strategy | Entirely CQS logic |
| Clock cutoffs and point buffers | Versioned CQS parameters | Not new defaults for every strategy |

Do not put CQS branches in generic PositionManager, hardcode Asia/Kolkata into generic Bar/Series, or make library import trade/UI services. Do not duplicate a bespoke simulator per future strategy. The existing UI and MCP already have divergent simulators; the proposed reusable replay path is a candidate for later convergence, not a migration performed silently here.

## Review item R1: additive shared replay API

Why: existing core Backtester and UI simulation fill signals at the observed close; core Backtester also does not expose full position state in its context. Neither supports the CQS stop timing/accounting contract. Merely adding CQS to the factory would produce an invalid comparison.

Proposal: add a separately selected replay module accepting immutable decisions and owning pending orders, fills and position state. Reuse existing BarSeries and Strategy evaluation concepts through adapters. Keep entry/exit/idle compatible; richer execution instructions use new typed opt-in interfaces, with no change to the existing TradeSignal union in phase one. Stops and per-position management updates are execution instructions, not an independent mutable position inside CQS.

Scope: new core source/exports and tests, new runner adapter, versioned result fields, explicit selection for CQS. Exact interfaces will be made concrete before implementation.

Potential impact: core public API and new shared accounting/execution responsibilities; UI integration could accidentally route old strategies through the new path. Guard the route explicitly and verify old-strategy results do not change. Different fill policies must always be visible in reports.

Review required before implementation: yes. A new exported core module is treated as a fundamentals change even when opt-in.

## Review item R2: shared data preparation and routing

Proposal: add explicit-range retrieval/import plus a session-aware aggregator as opt-in APIs; retain current DataService/provider behavior. Use new availability wrappers without changing the meaning of Bar.timestamp for existing consumers.

Potential impact: provider selection, imports, cache storage and time conventions can affect other strategies if existing fetch paths or database schemas are changed.

Review required before modifying existing shared fetch behavior, routing, cache/schema, market calendar consumers or timestamp contracts: yes. Additive pure helpers and local fixture preparation do not authorize changing those existing paths.

## Review item R3: later partial exits and live order lifecycle

Backtesting status, November 8: implemented under the user's authorization to proceed with shared partial exits. See the [concrete contract, consumer changes and validation](cqs_partial_exits.md). Only the opt-in replay and client position summaries changed; TradeSignal, PositionManager, live executors, broker reconciliation, persisted trading positions and MCP execution retain their existing behavior. Live partial-fill/contract work below remains deferred and requires its own design/review. The original proposal follows for scope history.

Proposal (phase two): quantities/reductions, partial fill accounting, retained option contract IDs and fill-acknowledged position transitions.

Potential impact: TradeSignal/PositionTransition action unions, PositionManager quantities, executors, broker reconciliation, client trade grouping, persisted positions and MCP output. This needs a separate concrete design and review; phase-one code must not widen existing unions as a shortcut.

Review required before implementation: yes. Partial exits are not a prerequisite for the explicitly simplified v1 variant.

## Review item R4: existing pivot and chart refactors

Pivot math is reusable, but moving existing PivotTrend onto a helper could alter rounding or warmup behavior. Existing chartDataBuilder assumes entry/full-exit pairs and omits costs when rebuilding equity.

Proposal: new CQS ledger supplies reconciled equity directly; keep legacy reports on their existing route. Defer refactoring PivotTrend, legacy equity accounting, commission semantics or other strategy defaults until separately reviewed.

Review required before behavioral change to existing consumers: yes. Existing defects can be documented without silently fixing them during CQS integration.

## Implementation guard

Before a review-gated change, provide the exact interfaces/files, old/new behavior, affected consumers, regression plan and migration/rollback approach. Wait for the user's review; do not interpret approval of this roadmap as blanket approval of future shared API changes.

Until then, permissible work includes the audit, fixtures and additive CQS-specific library definitions that do not change existing contracts or behavior. If those require a shared change, stop that change and continue only independent work. No review request is needed merely to make a normal local CQS implementation choice already delegated by the user.

## R1 concrete proposal for user review — first implementation increment

Status: approved by the user and implemented. Runtime definitions in `packages/core/src/replay/types.ts` are authoritative. Stops and entry bounds are optional in the shared API so other strategies need no dummy CQS constraints; CQS itself requires both. See `replay_migration_guide.md`. The initial review proposal is retained below for design context.

### Proposed files

- `packages/core/src/replay/types.ts`: immutable execution/position/context interfaces.
- `packages/core/src/replay/marketView.ts`: bounded access to observed history only.
- `packages/core/src/replay/ledger.ts`: cash, positions, fees, realized/unrealized equity and fill records.
- `packages/core/src/replay/orderExecution.ts`: pending market orders, active protective stops, adverse fills and entry bounds.
- `packages/core/src/replay/replay.ts`: chronological minute events and decision scheduling.
- `packages/core/src/replay/index.ts` and an additive export from `packages/core/src/index.ts`.
- `packages/core/__tests__/replay.test.ts`: feature-level execution/accounting scenarios.

The split follows responsibilities rather than placing a full engine in one file. Names may be shortened during implementation without changing the contract under review.

### Proposed API

```typescript
export interface ReplayMarketView {
  readonly length: number;
  at(index: number): Readonly<Bar> | undefined;
}

export interface ReplayPosition<PositionData> {
  readonly direction: 'long' | 'short';
  readonly quantity: number;
  readonly entryPrice: number;
  readonly entryTime: number;
  readonly protectiveStop: number;
  readonly data: Readonly<PositionData>;
}

export type ReplayDecision<PositionData> =
  | { readonly action: 'idle' }
  | {
      readonly action: 'entry';
      readonly direction: 'long' | 'short';
      readonly protectiveStop: number;
      readonly entryPriceBounds: {
        readonly minimumExclusive: number;
        readonly maximumExclusive: number;
      };
      readonly data: Readonly<PositionData>;
      readonly reason: string;
    }
  | { readonly action: 'exit'; readonly reason: string }
  | {
      readonly action: 'manage';
      readonly protectiveStop: number;
      readonly data: Readonly<PositionData>;
    };

export interface ReplayContext<PositionData> {
  readonly asOf: number;
  readonly market: ReplayMarketView;
  readonly position?: ReplayPosition<PositionData>;
  readonly equity: number;
}

export interface ReplayStrategy<PositionData> {
  readonly name: string;
  evaluate(context: ReplayContext<PositionData>): ReplayDecision<PositionData>;
}

export interface ReplaySettings {
  readonly initialCapital: number;
  readonly quantity: number;
  readonly sourceIntervalMs: number;
  readonly slippageRate: number;
  readonly commissionPerOrder: number;
  readonly commissionPerUnit: number;
  readonly decisionTimes: readonly number[];
  readonly sessions: readonly {
    sessionId: string;
    openTime: number;
    closeTime: number;
    entryStartTime: number;
    entryCutoffTime: number;
    squareOffTime: number;
  }[];
}

export function runReplay<PositionData>(
  source: BarSeries,
  strategy: ReplayStrategy<PositionData>,
  settings: ReplaySettings
): ReplayReport;
```

`ReplayReport` will contain: a versioned execution-policy ID, requested settings, accepted/cancelled order decisions with reasons, unique position/order IDs, fills (direction, quantity, price, timestamp, reason, commission, slippage), equity at observed minute closes, final cash/equity, remaining position summary, closed-position summaries and completeness status. Entry and exit fees are included in each closed position's net P&L. Annualized metrics remain in the reporting layer, not the execution loop.

CQS-specific position data stores the setup ID, frozen targets, target-one-reached flag and any CQS management fields. Core never interprets daily/hourly levels, pointer names, confidence labels or CQS setups. A CQS library class can implement the additive ReplayStrategy contract; the existing Strategy interface is not widened. A subsequent small adapter can expose entry/exit/idle if needed, but must not send CQS through legacy same-close simulation.

### Behavior and safety properties

- A replay strategy sees only a bounded view of source candles completed by `asOf`; no raw full-future series is passed to evaluate. Negative indexing stays within that observed prefix.
- Decisions are made at supplied Q boundaries. Market orders fill on the following contiguous source-bar open, not the decision candle close. Fill state, including actual entry price and fees, is visible at the next evaluation.
- Source bars are start-stamped; completion is timestamp + sourceIntervalMs. Fill timestamps refer to the actual opening event. Shared Bar.timestamp semantics do not change.
- At each source opening: process scheduled square-off/pending exits once; validate and fill pending entries only inside their session, before entry cutoff, and within the entry bounds after adverse slippage. At each source range: apply previously active protective stops. At close: update observed history and evaluate scheduled decisions. New trails take effect on the next source bar.
- The effective stop after a management decision may tighten only. An invalid/loosened/nonfinite instruction is rejected with a diagnostic. A newly proposed stop already beyond current price queues an exit instead of creating a retrospective fill.
- Only one position is open at a time; no pyramiding, reversals, partial quantities or implicit leverage. Reject an entry if its gross notional plus fees exceeds marked equity; never scale quantity silently. This remains a point-research cash model, not a futures margin model.
- Positive explicit initial capital/quantity and nonnegative fees are mandatory. The research runner requires nonzero adverse slippage; deterministic execution fixtures may use zero friction to hand-check accounting. A production research request never derives capital from the dataset's future last price.
- Missing expected source bars inside a supplied session invalidate headline results. Do not carry pending entries across missing rows or into another session. The source validator reports the exact window; the replay does not fill the gap with invented OHLC.
- Pre-scheduled square-off uses its known opening time. If the observation is absent or the sample ends with exposure, report incomplete with marked open exposure. Never force a fictitious last-close exit.
- Return immutable snapshots/copies (including strategy position data) so evaluation cannot mutate the authoritative ledger. Deterministic repeat evaluation is a validation target.

### Impact and compatibility

No edits are proposed to `types.ts`, `strategy.ts`, `position.ts`, `backtest.ts`, existing TradeSignal/PositionTransition unions, live executors or existing UI simulation behavior. The only existing core file touched is its public barrel to export the new opt-in module.

CQS later opts into runReplay explicitly in a separate runner. Existing strategy IDs continue using their current UI path. UI chart adapters consume the new ledger's equity directly for CQS; the existing equity builder is not silently rewritten. API/client result schemas will be additive and versioned, with a separate review if a change affects existing responses.

Main risk: two strategy contracts temporarily coexist. This is preferable to forcing CQS execution instructions into untyped metadata understood only by a simulator. Keep both named and documented; migrating older strategies is outside this increment.

### Verification and rollback

One feature suite will cover: long and short round trips; entry-minute and gap stops; T1 stop updates; order rejection at executable-price bounds; costs and cash/equity reconciliation; scheduled exits; missing/truncated sessions; repeated decisions and bounded history. Tests should combine related execution/accounting behavior rather than mirror each helper.

Run existing core and library regressions and compile direct consumers (data, trade, UI server, MCP) before integration. Record a deterministic legacy strategy fixture before and after any runner routing changes.

Rollback: remove the new replay module/export and CQS opt-in route. There are no database migrations or changes to old strategy defaults in this proposal.

### Review requested

R1 was approved. Implementation proceeds under that approval and the subsequent authorization for clean shared-core improvements. Existing strategy migration, derivative/live activation and destructive schema changes are not implied. R2 uses a new explicit provider-range path; legacy cache/provider routing is unchanged.
