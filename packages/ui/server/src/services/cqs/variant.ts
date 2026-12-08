import { CQSParameters, CQS_VARIANT } from '@quantomate/library';
import { CQS_PARTIAL_EXIT_VARIANT, CQS_PROVIDER_DAILY_VARIANT } from './macroPolicy';

/** Explicit experiment identities; each differs from its comparator by one selected policy. */
export function resolveCQSVariant(macroBasis: string | undefined, parameters: Required<CQSParameters>): string {
  const edge = parameters.entryTrigger === 'setup-edge', half = parameters.target1Booking === 'half';
  if ((edge || half) && macroBasis !== 'provider-daily') {
    throw new Error('Setup-edge entries and T1 half booking require the provider-daily macro variant');
  }
  if (edge) return half ? 'cqs-v5-half-t1-setup-edge-provider-daily' : 'cqs-v4-no-partials-setup-edge-provider-daily';
  if (half) return CQS_PARTIAL_EXIT_VARIANT;
  return macroBasis === 'provider-daily' ? CQS_PROVIDER_DAILY_VARIANT : CQS_VARIANT;
}
