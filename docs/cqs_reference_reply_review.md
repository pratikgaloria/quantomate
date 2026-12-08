# Review of the author's DOCX reply

Reviewed November 12, 2026. Source: user-supplied `PRTIK-prompt-reply.docx`. This is a verification review; no strategy or execution implementation was changed.

## What the reply establishes

The author explicitly discloses that no systematic multi-month automated backtest ledger supported the earlier accuracy/profitability figures. It attributes those figures to selected micro-samples, structural back-projection and heuristic pattern recognition. No underlying observations, counts or timestamped ledger accompany those claims in this reply.

It defines accuracy as structural directional reliability / reaching T1 before an initial stop, which is different from our percentage of complete positions closing at positive net P&L. Neither metric can substitute for the other. A T1 touch can coexist with a losing net round trip after remaining exposure and costs. The claimed high accuracy remains unverified even under the author's definition.

The three supposed trade traces contain no actual dates, prices, source candles, state values or fills. They are scenarios, not independently checkable historical observations.

## The Python class is not a faithful reference implementation

| Topic | Reply's prose | Supplied Python / comparison with original markdown |
|---|---|---|
| Q support/resistance | Exact CQS construction claimed | Uses current-bar midpoint proxies, not the original previous-completed-Q pivot formulas. `calculate_pivots` exists but is not used by `process_bar`. |
| Q pointer | Confirmed multi-timeframe states | Replaces the persistent Q pointer with a comparison against 10-minute support. The original carries its previous pointer inside its own Q band. |
| W/D/H/T state engine | Timeframe construction and gatekeepers claimed | No aggregation driver or W/H/TPTRD/FLOW state construction is supplied. Daily resistance/support arguments are unused. Subtrend mapping is defined but not used in execution. |
| Entry modules | Original CQS intended | Implements two simplified flat-entry predicates, rather than the original seven specified entry paths and priority structure. |
| Fill timing | Next-bar open | Executes immediately at the supplied current close; opening argument is unused and there is no pending-order queue. |
| Stops | Intrabar high/low checks | Checks only close against 10M thresholds or hardcoded entry-price +/-1%; no range-based protective-stop execution. These also differ from the original structural stop rules. |
| Targets and partial exits | Frozen targets and 50% T1 booking | No stored target prices, T1 booking or residual-quantity lifecycle. Quantity is always one. |
| Session boundaries and opening seed | Rolling windows and prior EOD settlement | No executable boundaries. The original specifically prescribes 09:15–10:00 H, a five-minute opening T, and prior-session 15:00–15:30 opening-H seed, rather than an unspecified EOD seed. |
| Trade traces and reversal | Narrative describes a spring reversal | No timestamped trace; the supplied method closes an existing short and returns, without implementing the described same-event reverse entry. |

This is not a controlled alternative implementation of the original specification. A profitable run of this simplified class, even if one were produced, would not validate the original markdown system.

## Demonstrated numerical defects

I extracted the supplied class without changing its logic and ran synthetic arithmetic probes. Its unused NumPy/Pandas imports are not needed for these checks. No result below is a market trade or a strategy-performance test.

| Probe | Snippet result | Correct accounting / stated behavior |
|---|---|---|
| Long entry at close 100, slipped fill 100.01, one unit and entry fee 1 | Equity 100,099.00 | Equity 99,998.99: initial capital less fee and unrealized adverse fill difference |
| Short entry at close 100, slipped fill 99.99, same capital/fee | Equity 99,899.00 | Equity 99,998.99 |
| Long fill 100.01; next low 98, close 100 | Remains long despite low crossing its own 99.0099 stop threshold | An intrabar-stop implementation must process the crossing; this method only checks close |
| Long 100.01, exit 101.48985, fee 1 on entry and exit | Logged trade net P&L +0.47985 | Capital change -0.52015; omitted entry fee flips the win/loss classification |

The open-equity formula adds/subtracts the entire current price even though entry cash only deducted a fee, rather than accounting for principal or adding unrealized P&L relative to entry. Flat final cash in a completed round trip includes both fees, while the trade log includes only the exit fee. Thus the trade ledger and capital change disagree.

## What this does not establish

These defects do not prove our implementation captures every original intention. Our audits establish consistency with the declared variants, arithmetic and causal execution; they do not substitute for an independent interpretation of the source system. Confirmed versus developing states, daily price convention, exact seeding, signal/fill timing and the complete entry predicates remain subjects for direct reconciliation.

The reply's explanations involving whipsaw, confirmation lag and friction are possible hypotheses, not empirical explanations of our losses. It provides neither trade-matched analysis nor controlled ablation results proving them. Its explicit confirmation-at-close and intrabar-stop descriptions also overlap policies already used in our replay.

## Next verification step

Use one real session before requesting another large reference engine. I prepared `nifty-reference-pack-2026-05-04.zip` with May 4 minute data, April 29/30 minute warmup, provider daily history/calendar through May 4 and original source provenance. It contains 1,125 minute bars and 81 daily candles. It deliberately excludes our decisions and trade outputs.

Ask the author to resolve the contradictions above, restore the original explicit rules, declare initialization/publication assumptions and calculate actual levels and rule booleans from these supplied inputs. If it can execute, obtain every May 4 signal/fill; otherwise obtain runnable code without invented output. Compare the first differing state or decision before changing production strategy rules or attempting optimization.

The JSON in the pack records our provider-daily policy for reproducibility, not as proof of the author's intended policy. A different interpretation must be stated and separately identified before comparison. Two preceding minute sessions are the provided warmup; any need for earlier state history must be disclosed rather than seeded using future data.

Evidence artifacts are under the session visualization directory in `cqs-reference-verification/`: extracted reply, unchanged reference class, runnable synthetic checks, numeric check output and real-data reconciliation pack. No supplied class was integrated into the library.
