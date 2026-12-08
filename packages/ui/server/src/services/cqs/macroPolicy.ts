import { CQSMacroPolicy } from '@quantomate/data';

export const CQS_PROVIDER_DAILY_VARIANT = 'cqs-v2-no-partials-provider-daily';
export const CQS_PARTIAL_EXIT_VARIANT = 'cqs-v3-half-t1-provider-daily';

export function resolveCQSMacroPolicy(basis: string = 'baseline-mixed', seedDate?: string): CQSMacroPolicy {
  if (basis === 'baseline-mixed') return { basis };
  if (basis !== 'provider-daily') throw new Error('CQS macro policy must be baseline-mixed or provider-daily');
  if (!seedDate || !/^\d{4}-\d{2}-\d{2}$/.test(seedDate) || !Number.isFinite(Date.parse(seedDate))
    || new Date(seedDate).toISOString().slice(0, 10) !== seedDate) {
    throw new Error('Provider-daily requires an explicit macro seed date (YYYY-MM-DD), held fixed across compared ranges');
  }
  return { basis, seedDate };
}
