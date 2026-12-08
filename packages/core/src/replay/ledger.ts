import { copyReplayValue } from './marketView';
import { ReplayClosedPosition, ReplayDecision, ReplayFill, ReplayPosition, ReplaySettings } from './types';

export class ReplayLedger<PositionData> {
  private cash: number;
  private activePosition?: ReplayPosition<PositionData>;
  private entryCommission = 0;
  private realizedGrossProfit = 0;
  private exitCommissions = 0;
  readonly fills: ReplayFill[] = [];
  readonly positions: ReplayClosedPosition<PositionData>[] = [];

  constructor(private readonly settings: ReplaySettings) {
    this.cash = settings.initialCapital;
  }

  get finalCash(): number { return this.cash; }
  get position(): ReplayPosition<PositionData> | undefined { return copyReplayValue(this.activePosition); }

  equity(price: number): number {
    if (!this.activePosition) return this.cash;
    const signedQuantity = this.activePosition.quantity * (this.activePosition.direction === 'long' ? 1 : -1);
    return this.cash + signedQuantity * price;
  }

  commission(quantity = this.settings.quantity): number {
    return this.settings.commissionPerOrder + quantity * this.settings.commissionPerUnit;
  }

  enter(orderId: string, intent: Extract<ReplayDecision<PositionData>, { action: 'entry' }>, price: number, reference: number, timestamp: number): void {
    const commission = this.commission();
    const positionId = `position-${this.positions.length + 1}`;
    this.activePosition = {
      id: positionId, direction: intent.direction, quantity: this.settings.quantity,
      entryPrice: price, entryTime: timestamp, protectiveStop: intent.protectiveStop,
      data: copyReplayValue(intent.data),
    };
    this.entryCommission = commission;
    this.realizedGrossProfit = 0;
    this.exitCommissions = 0;
    this.cash += (intent.direction === 'short' ? 1 : -1) * price * this.settings.quantity - commission;
    this.fills.push({ orderId, positionId, action: 'entry', direction: intent.direction,
      quantity: this.settings.quantity, price, timestamp, reason: intent.reason, commission,
      slippage: Math.abs(price - reference) * this.settings.quantity, timing: 'open' });
  }

  exit(orderId: string, price: number, reference: number, timestamp: number, reason: string, timing: ReplayFill['timing'],
    quantity = this.activePosition!.quantity): void {
    const position = this.activePosition!;
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > position.quantity) throw new Error('Invalid exit quantity');
    const commission = this.commission(quantity);
    const grossProfit = (price - position.entryPrice) * quantity * (position.direction === 'long' ? 1 : -1);
    this.cash += (position.direction === 'long' ? 1 : -1) * price * quantity - commission;
    this.fills.push({ orderId, positionId: position.id, action: 'exit', direction: position.direction,
      quantity, price, timestamp, reason, commission,
      slippage: Math.abs(price - reference) * quantity, timing });
    this.realizedGrossProfit += grossProfit;
    this.exitCommissions += commission;
    if (quantity < position.quantity) {
      this.activePosition = { ...position, quantity: position.quantity - quantity };
      return;
    }
    this.positions.push({ position: { ...copyReplayValue(position), quantity: this.settings.quantity }, exitPrice: price, exitTime: timestamp,
      exitReason: reason, grossProfit: this.realizedGrossProfit,
      netProfit: this.realizedGrossProfit - this.exitCommissions - this.entryCommission,
      commission: this.exitCommissions + this.entryCommission });
    this.activePosition = undefined;
  }

  manage(stop: number, data: Readonly<PositionData>): void {
    this.activePosition = { ...this.activePosition!, protectiveStop: stop, data: copyReplayValue(data) };
  }
}
