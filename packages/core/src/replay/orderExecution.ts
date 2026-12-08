import { Bar } from '../types';
import { ReplayLedger } from './ledger';
import { copyReplayValue } from './marketView';
import { ReplayDecision, ReplayDiagnostic, ReplayOrderEvent, ReplaySession, ReplaySettings } from './types';
import { isQuantityAligned } from './quantity';

type MarketDecision<T> = Extract<ReplayDecision<T>, { action: 'entry' | 'exit' }>
  | { readonly action: 'reduce'; readonly quantity: number; readonly reason: string };
interface PendingOrder<T> { id: string; intent: MarketDecision<T>; fillTime: number; sessionId: string; }

/** Execution semantics shared by strategies, with no CQS-specific branches. */
export class ReplayExecution<T> {
  private sequence = 0;
  private pending?: PendingOrder<T>;
  readonly orders: ReplayOrderEvent[] = [];
  readonly diagnostics: ReplayDiagnostic[] = [];

  constructor(readonly ledger: ReplayLedger<T>, private readonly settings: ReplaySettings) {}

  diagnostic(timestamp: number, code: string, message: string): void {
    this.diagnostics.push({ timestamp, code, message });
  }

  private nextId(): string { return `order-${++this.sequence}`; }
  private event(id: string, timestamp: number, action: 'entry' | 'exit', status: ReplayOrderEvent['status'], reason: string): void {
    this.orders.push({ orderId: id, timestamp, action, status, reason });
  }

  private slipped(price: number, buy: boolean): number {
    return price * (1 + (buy ? 1 : -1) * this.settings.slippageRate);
  }

  cancelPending(timestamp: number, reason: string): void {
    if (!this.pending) return;
    this.event(this.pending.id, timestamp, this.pending.intent.action === 'entry' ? 'entry' : 'exit', 'cancelled', reason);
    this.pending = undefined;
  }

  close(reference: number, timestamp: number, reason: string, timing: 'open' | 'intrabar' = 'open', orderId?: string): void {
    const position = this.ledger.position;
    if (!position) return;
    const id = orderId ?? this.nextId();
    this.ledger.exit(id, this.slipped(reference, position.direction === 'short'), reference, timestamp, reason, timing);
    this.event(id, timestamp, 'exit', 'filled', reason);
  }

  openBar(bar: Bar, session: ReplaySession): void {
    if (bar.timestamp >= session.squareOffTime) {
      this.cancelPending(bar.timestamp, 'session-square-off');
      this.close(bar.open, bar.timestamp, 'session-square-off');
      return;
    }
    const order = this.pending;
    if (!order) return;
    this.pending = undefined;
    if (order.fillTime !== bar.timestamp || order.sessionId !== session.sessionId) {
      this.event(order.id, bar.timestamp, order.intent.action === 'entry' ? 'entry' : 'exit', 'cancelled', 'noncontiguous-source');
      return;
    }
    if (order.intent.action === 'exit' || order.intent.action === 'reduce') {
      const position = this.ledger.position;
      if (!position) {
        this.event(order.id, bar.timestamp, 'exit', 'cancelled', 'no-position');
        return;
      }
      const beyondStop = this.settings.protectiveStopMode !== 'strategy-close' && position.protectiveStop !== undefined &&
        (position.direction === 'long' ? bar.open <= position.protectiveStop : bar.open >= position.protectiveStop);
      if (order.intent.action === 'reduce') {
        if (beyondStop) {
          this.event(order.id, bar.timestamp, 'exit', 'cancelled', 'protective-stop-precedes-reduction');
          this.close(bar.open, bar.timestamp, 'protective-stop');
        } else {
          this.ledger.exit(order.id, this.slipped(bar.open, position.direction === 'short'), bar.open, bar.timestamp,
            order.intent.reason, 'open', order.intent.quantity);
          this.event(order.id, bar.timestamp, 'exit', 'filled', order.intent.reason);
        }
        return;
      }
      if (beyondStop) this.diagnostic(bar.timestamp, 'simultaneous-exit-and-stop', order.intent.reason);
      this.close(bar.open, bar.timestamp, beyondStop ? 'protective-stop' : order.intent.reason, 'open', order.id);
      return;
    }
    const intent = order.intent;
    const price = this.slipped(bar.open, intent.direction === 'long');
    let rejection: string | undefined;
    if (this.ledger.position) rejection = 'position-already-open';
    else if (bar.timestamp < session.entryStartTime || bar.timestamp >= session.entryCutoffTime) rejection = 'entry-window-closed';
    else if (intent.entryPriceBounds && (price <= intent.entryPriceBounds.minimumExclusive || price >= intent.entryPriceBounds.maximumExclusive)) rejection = 'entry-price-outside-bounds';
    else if (intent.protectiveStop !== undefined &&
      (intent.direction === 'long' ? intent.protectiveStop >= price : intent.protectiveStop <= price)) rejection = 'invalid-protective-stop';
    else if (price * this.settings.quantity + this.ledger.commission() > this.ledger.equity(bar.open)) rejection = 'insufficient-equity';
    if (rejection) this.event(order.id, bar.timestamp, 'entry', 'cancelled', rejection);
    else {
      this.ledger.enter(order.id, intent, price, bar.open, bar.timestamp);
      this.event(order.id, bar.timestamp, 'entry', 'filled', intent.reason);
    }
  }

  protect(bar: Bar): void {
    if (this.settings.protectiveStopMode === 'strategy-close') return;
    const position = this.ledger.position;
    if (!position || position.protectiveStop === undefined) return;
    const isLong = position.direction === 'long';
    const crossedAtOpen = isLong ? bar.open <= position.protectiveStop : bar.open >= position.protectiveStop;
    const crossedRange = isLong ? bar.low <= position.protectiveStop : bar.high >= position.protectiveStop;
    if (crossedAtOpen || crossedRange) {
      this.close(crossedAtOpen ? bar.open : position.protectiveStop, bar.timestamp, 'protective-stop', crossedAtOpen ? 'open' : 'intrabar');
    }
  }

  decide(decision: ReplayDecision<T>, timestamp: number, price: number, session: ReplaySession): void {
    const position = this.ledger.position;
    if (decision.action === 'idle') {
      if (decision.reason) this.diagnostic(timestamp, 'strategy-skip', decision.reason);
      return;
    }
    if (decision.action === 'manage') {
      if (!position) { this.diagnostic(timestamp, 'invalid-management', 'No position to manage'); return; }
      const stop = decision.protectiveStop;
      const loosens = position.protectiveStop !== undefined &&
        (position.direction === 'long' ? stop < position.protectiveStop : stop > position.protectiveStop);
      if (!Number.isFinite(stop) || stop <= 0 || loosens) {
        this.diagnostic(timestamp, 'invalid-management', 'Protective stop must be finite, positive and may only tighten'); return;
      }
      const reduction = decision.reduce;
      if (reduction && (this.settings.quantityStep === undefined
        || !isQuantityAligned(reduction.quantity, this.settings.quantityStep)
        || reduction.quantity >= position.quantity
        || !isQuantityAligned(position.quantity - reduction.quantity, this.settings.quantityStep)
        || !reduction.reason)) {
        this.diagnostic(timestamp, 'invalid-reduction', 'Reduction requires aligned quantities and must leave at least one step open'); return;
      }
      const breached = position.direction === 'long' ? stop >= price : stop <= price;
      this.ledger.manage(stop, decision.data);
      if (breached) this.queue({ action: 'exit', reason: 'trail-beyond-price' }, timestamp, session);
      else if (reduction) this.queue({ action: 'reduce', ...reduction }, timestamp, session);
      return;
    }
    if (decision.action === 'entry') {
      const bounds = decision.entryPriceBounds;
      if (!['long', 'short'].includes(decision.direction)
        || (decision.protectiveStop !== undefined && (!Number.isFinite(decision.protectiveStop) || decision.protectiveStop <= 0))
        || (bounds && (!Number.isFinite(bounds.minimumExclusive) || !Number.isFinite(bounds.maximumExclusive)
          || bounds.minimumExclusive >= bounds.maximumExclusive))) {
        this.diagnostic(timestamp, 'invalid-entry', 'Invalid direction, protective stop or entry price bounds'); return;
      }
      if (position || timestamp < session.entryStartTime || timestamp >= session.entryCutoffTime) return;
    } else if (!position) return;
    this.queue(decision, timestamp, session);
  }

  private queue(intent: MarketDecision<T>, timestamp: number, session: ReplaySession): void {
    const id = this.nextId();
    this.cancelPending(timestamp, 'replaced-order');
    this.pending = { id, intent: copyReplayValue(intent), fillTime: timestamp, sessionId: session.sessionId };
    this.event(id, timestamp, intent.action === 'entry' ? 'entry' : 'exit', 'queued', intent.reason);
  }
}
