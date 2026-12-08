import path from 'node:path';
import { prisma } from '@quantomate/db';
import {
  FileHistoryArchive, HistoricalDataError, KiteHistoricalCredentials, KiteHistoricalSource,
  KiteInstrumentMapper, YahooHistoricalSource,
} from '@quantomate/data';

export type CQSHistorySelection = 'auto' | 'kite' | 'yahoo' | 'cache';

async function loadKiteHistoricalCredentials(): Promise<KiteHistoricalCredentials> {
  const apiKey = process.env.ZERODHA_API_KEY;
  if (!apiKey) throw new HistoricalDataError('authentication', 'Kite history needs ZERODHA_API_KEY and a connected Zerodha session; connect it in the Trading page');
  if (process.env.ZERODHA_ACCESS_TOKEN) return { apiKey, accessToken: process.env.ZERODHA_ACCESS_TOKEN };
  let session;
  try {
    session = await prisma.tradingSession.findFirst({ where: { provider: 'zerodha' }, orderBy: { createdAt: 'desc' } });
  } catch { throw new HistoricalDataError('authentication', 'Could not load the Kite session from the database. Check the database connection and reconnect Zerodha'); }
  if (!session) throw new HistoricalDataError('authentication', 'Connect Zerodha in the Trading page to download archived minute history');
  const loginDate = new Date(session.createdAt.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  const nextDate = new Date(Date.parse(loginDate) + 86_400_000).toISOString().slice(0, 10);
  if (Date.now() >= Date.parse(`${nextDate}T06:00:00+05:30`)) {
    throw new HistoricalDataError('authentication', 'Stored Kite session has expired. Reconnect Zerodha in the Trading page, then retry the historical backtest; the archive is retained');
  }
  return { apiKey, accessToken: session.accessToken };
}

/** Source instances are local to research; never mutate DataService.provider or broker state. */
export function createCQSHistoryAccess() {
  const archive = new FileHistoryArchive(process.env.QUANTOMATE_HISTORY_ARCHIVE
    ?? path.resolve(__dirname, '../../../../../../.cache/market-history'));
  let credentials: Promise<KiteHistoricalCredentials> | undefined;
  const getCredentials = () => credentials ??= loadKiteHistoricalCredentials();
  const token = KiteInstrumentMapper.getInstrumentToken('NSE:NIFTY 50');
  return {
    archive, getCredentials,
    kite: new KiteHistoricalSource(getCredentials, { symbol: '^NSEI', token: token ?? 0 }),
    yahoo: new YahooHistoricalSource(),
  };
}
