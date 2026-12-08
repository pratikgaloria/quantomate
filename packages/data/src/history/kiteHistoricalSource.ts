import { Bar } from '@quantomate/core';
import { HistoricalDataError, HistoricalInterval, HistoricalSource } from './types';
import { retryHistoricalRead, scheduleKiteHistoricalRead } from './retry';

export interface KiteHistoricalCredentials { readonly apiKey: string; readonly accessToken: string; }

/** Historical-only client. No order, account-state or global DataService operations. */
export class KiteHistoricalSource implements HistoricalSource {
  readonly id = 'kite';
  readonly maximumDays = { '1m': 30, '1d': 180 };

  constructor(
    private readonly credentials: () => Promise<KiteHistoricalCredentials>,
    private readonly instrument: { readonly symbol: string; readonly token: number },
    private readonly fetcher: typeof fetch = fetch
  ) {}

  async fetch(symbol: string, interval: HistoricalInterval, startDate: string, endDate: string): Promise<readonly Bar[]> {
    if (symbol !== this.instrument.symbol) throw new HistoricalDataError('provider', 'Historical source instrument does not match the requested symbol');
    const credentials = await this.credentials();
    if (!credentials.apiKey || !credentials.accessToken) throw new HistoricalDataError('authentication', 'Reconnect Zerodha in the Trading page to download historical data');
    if (!Number.isSafeInteger(this.instrument.token) || this.instrument.token <= 0) throw new HistoricalDataError('provider', 'Historical instrument mapping is missing; refresh the instrument list');
    const endpoint = new URL(`https://api.kite.trade/instruments/historical/${this.instrument.token}/${interval === '1m' ? 'minute' : 'day'}`);
    endpoint.searchParams.set('from', `${startDate} 00:00:00`);
    endpoint.searchParams.set('to', `${endDate} 23:59:59`);
    return retryHistoricalRead(() => scheduleKiteHistoricalRead(credentials.apiKey, async () => {
      let response: Response;
      try {
        response = await this.fetcher(endpoint, { headers: { 'X-Kite-Version': '3', Authorization: `token ${credentials.apiKey}:${credentials.accessToken}` }, signal: AbortSignal.timeout(20_000) });
      } catch { throw new HistoricalDataError('provider', 'Kite historical request failed or timed out'); }
      const payload = await response.json().catch(() => undefined) as {
        status?: string; error_type?: string; data?: { candles?: unknown[][] };
      } | undefined;
      if (response.status === 401 || payload?.error_type === 'TokenException') {
        throw new HistoricalDataError('authentication', 'Kite session expired. Reconnect Zerodha through the Trading page, then retry; completed cached data is retained');
      }
      if (response.status === 403) throw new HistoricalDataError('permission', 'Kite historical access was denied. Check the session and historical-data subscription in your Kite account');
      if (!response.ok || payload?.status !== 'success' || !Array.isArray(payload.data?.candles)) {
        throw new HistoricalDataError(response.status === 400 || response.status === 404 ? 'coverage' : 'provider', `Kite historical request failed (HTTP ${response.status}); no replacement candles were generated`);
      }
      return payload.data.candles.map(row => {
        if (!Array.isArray(row) || row.length < 6 || typeof row[0] !== 'string') {
          throw new HistoricalDataError('coverage', 'Kite returned a malformed historical candle');
        }
        return { timestamp: Date.parse(row[0]), open: Number(row[1]), high: Number(row[2]),
          low: Number(row[3]), close: Number(row[4]), volume: Number(row[5] ?? 0) };
      });
    }), error => error instanceof HistoricalDataError && error.code === 'provider');
  }
}
