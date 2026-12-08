export function isQuantityAligned(quantity: number, step: number): boolean {
  return Number.isFinite(quantity) && quantity > 0 && Number.isFinite(step) && step > 0
    && Number.isSafeInteger(Math.round(quantity / step))
    && Math.abs(quantity / step - Math.round(quantity / step)) <= 1e-9;
}

/** Round a requested fraction down while keeping at least one quantity step open. */
export function partialExitQuantity(quantity: number, fraction: number, step: number): number {
  if (!isQuantityAligned(quantity, step) || !Number.isFinite(fraction) || fraction <= 0 || fraction >= 1) {
    throw new Error('Partial quantity requires aligned positive units, a positive step and a fraction between zero and one');
  }
  const units = Math.round(quantity / step);
  return Math.min(units - 1, Math.floor(units * fraction + 1e-9)) * step;
}
