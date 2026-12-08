import { CQSAflFrameFilter, CQSAflMarketFilters, CQSAflSetup } from '@quantomate/library';

type Frame = 'weekly' | 'daily' | 'hourly';
type FilterKey = `${Frame}${'Subtrends' | 'Locations' | 'Flow'}`;
export interface CQSBacktestParameters {
  readonly strategyVariant?: 'afl-presets';
  readonly direction?: 'long' | 'short' | 'both';
  readonly aflSetup?: string;
  readonly aflBufferPoints?: number;
  readonly aflZoneTolerance?: number;
  readonly aflTradeMode?: 'setups' | 'direct';
  readonly aflUsePresets?: boolean;
  readonly aflGatingMode?: 'manual' | 'optimizer';
  readonly aflWeeklySubtrends?: string;
  readonly aflWeeklyLocations?: string;
  readonly aflWeeklyFlow?: string;
  readonly aflDailySubtrends?: string;
  readonly aflDailyLocations?: string;
  readonly aflDailyFlow?: string;
  readonly aflHourlySubtrends?: string;
  readonly aflHourlyLocations?: string;
  readonly aflHourlyFlow?: string;
}

function readCodes(value: string | undefined, max: number, single: boolean): number[] {
  if (value === undefined || value.trim() === '' || value.trim() === '0') return [];
  const codes = value.split(',').map(code => Number(code.trim()));
  if ((single && codes.length > 1) || codes.some(code => !Number.isInteger(code) || code < 1 || code > max)) {
    throw new Error(`CQS AFL gate expects ${single ? 'one code' : 'comma-separated codes'} from 1 to ${max}, or 0 for any`);
  }
  return codes;
}

export function resolveCQSAflOptions(parameters: CQSBacktestParameters) {
  const { aflTradeMode = 'setups', aflGatingMode = 'manual', aflUsePresets = true } = parameters;
  if (!['setups', 'direct'].includes(aflTradeMode) || !['manual', 'optimizer'].includes(aflGatingMode)
    || typeof aflUsePresets !== 'boolean') throw new Error('Invalid CQS AFL trade or gating mode');

  const filter = (frame: Frame): CQSAflFrameFilter => {
    const get = (suffix: 'Subtrends' | 'Locations' | 'Flow') => {
      const name: FilterKey = `${frame}${suffix}`;
      const key = `afl${name[0].toUpperCase()}${name.slice(1)}` as keyof CQSBacktestParameters;
      const value = parameters[key];
      if (value !== undefined && typeof value !== 'string') throw new Error(`Invalid CQS AFL filter: ${key}`);
      return value;
    };
    const optimized = aflGatingMode === 'optimizer' && frame !== 'weekly';
    const flow = optimized && frame === 'daily' ? 0 : Number(get('Flow') ?? 0);
    if (flow !== -1 && flow !== 0 && flow !== 1) throw new Error('CQS AFL flow expects -1, 0 or 1');
    return {
      subtrends: readCodes(get('Subtrends'), 6, optimized),
      locations: optimized && frame === 'hourly' ? [] : readCodes(get('Locations'), 4, optimized),
      flow,
    };
  };
  const marketFilters: CQSAflMarketFilters = { weekly: filter('weekly'), daily: filter('daily'), hourly: filter('hourly') };
  return {
    buffer: parameters.aflBufferPoints ?? 20,
    tolerance: parameters.aflZoneTolerance ?? 20,
    direction: parameters.direction ?? 'both',
    setup: parameters.aflSetup === undefined || parameters.aflSetup === 'all'
      ? undefined : Number(parameters.aflSetup) as CQSAflSetup,
    direct: aflTradeMode === 'direct',
    presets: aflUsePresets,
    marketFilters,
  } as const;
}
