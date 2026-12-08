import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { ArchivedHistoryDay, HistoricalDataError, HistoricalInterval, HistoryArchive } from './types';
import { validateHistoryDate } from './dates';

/** Provider-partitioned immutable daily files, published atomically without credentials. */
export class FileHistoryArchive implements HistoryArchive {
  constructor(readonly directory: string) {}

  private file(source: string, symbol: string, interval: HistoricalInterval, date: string): string {
    validateHistoryDate(date);
    if (!/^[a-z][a-z0-9-]{0,40}$/.test(source) || !symbol || !['1m', '1d'].includes(interval)) throw new Error('Invalid history archive key');
    return path.join(this.directory, source, encodeURIComponent(symbol), interval, `${date}.json`);
  }

  async read(source: string, symbol: string, interval: HistoricalInterval, date: string): Promise<ArchivedHistoryDay | undefined> {
    const file = this.file(source, symbol, interval, date);
    try {
      const data: ArchivedHistoryDay = JSON.parse(await fs.readFile(file, 'utf8'));
      if (data.version !== 1 || data.source !== source || data.symbol !== symbol || data.interval !== interval
        || data.date !== date || !Array.isArray(data.bars) || !Number.isFinite(Date.parse(data.fetchedAt))) throw new Error('Invalid archive envelope');
      return data;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw new HistoricalDataError('archive', `Invalid history archive file for ${source}/${symbol}/${interval}/${date}; repair or remove that file before retrying`);
    }
  }

  async write(day: ArchivedHistoryDay): Promise<void> {
    const file = this.file(day.source, day.symbol, day.interval, day.date);
    await fs.mkdir(path.dirname(file), { recursive: true });
    const temporary = `${file}.${randomUUID()}.tmp`;
    await fs.writeFile(temporary, JSON.stringify(day) + '\n', { flag: 'wx' });
    try {
      // An existing complete day wins. A partial write is never visible to readers.
      await fs.link(temporary, file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      const existing = await this.read(day.source, day.symbol, day.interval, day.date);
      const fields = ['timestamp', 'open', 'high', 'low', 'close', 'volume'] as const;
      if (!existing || existing.bars.length !== day.bars.length || existing.bars.some((bar, index) =>
        fields.some(field => bar[field] !== day.bars[index][field]))) {
        throw new HistoricalDataError('archive', `Conflicting archived candles for ${day.source}/${day.symbol}/${day.interval}/${day.date}; no existing data was overwritten`);
      }
    } finally {
      await fs.unlink(temporary);
    }
  }
}

const pendingLoads = new Map<string, Promise<unknown>>();

/** Coalesce identical requests in this process; independent processes still publish atomically. */
export async function coalesceHistoryRequest<T>(key: string, load: () => Promise<T>): Promise<T> {
  const existing = pendingLoads.get(key);
  if (existing) return existing as Promise<T>;
  const request = load();
  pendingLoads.set(key, request);
  try { return await request; }
  finally { if (pendingLoads.get(key) === request) pendingLoads.delete(key); }
}
