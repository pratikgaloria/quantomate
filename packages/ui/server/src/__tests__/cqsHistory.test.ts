import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { FileHistoryArchive, HistoricalSource, historyDates, prepareCQSData } from '@quantomate/data';
import { loadCQSHistory } from '../services/cqs/historyLoader';
import { verifyCQSRangeOverlap } from '../services/cqs/verifyRangeOverlap';

async function main() {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'cqs-history-feature-'));
  try {
    const calls: Array<{ interval: string; first: string; last: string }> = [];
    const kite: HistoricalSource = { id: 'kite', maximumDays: { '1m': 30, '1d': 180 }, fetch: async (_symbol, interval, first, last) => {
      calls.push({ interval, first, last });
      return historyDates(first, last).filter(date => ![0, 6].includes(new Date(date).getUTCDay())).flatMap(date => {
        const openTime = Date.parse(`${date}T09:15:00+05:30`);
        const count = interval === '1m' ? 375 : 1;
        return Array.from({ length: count }, (_, index) => ({ timestamp: openTime + index * 60_000,
          open: 100, high: 101, low: 99, close: 100, volume: 0 }));
      });
    } };
    const forbidden: HistoricalSource = { id: 'yahoo', maximumDays: { '1m': 5, '1d': 180 },
      fetch: async () => { throw new Error('A cached Kite run must never mix Yahoo history'); } };
    let credentialReads = 0;
    const dependencies = { archive: new FileHistoryArchive(directory), archiveKey: directory, kite, yahoo: forbidden,
      getCredentials: async () => { credentialReads++; throw new Error('No live login for offline replay'); }, now: Date.parse('2026-10-31T18:00Z') };
    const result = await loadCQSHistory('^NSEI', '2026-05-01', '2026-10-30', 'kite', dependencies);
    assert.ok(result.tradingDates.length > 120, 'Six months must retain all supplied normal sessions');
    assert.equal(result.minuteBars.length, result.tradingDates.length * 375);
    assert.ok(calls.filter(call => call.interval === '1m').length > 1, 'Minute requests must be chunked');
    assert.ok(calls.every(call => (Date.parse(call.last) - Date.parse(call.first)) / 86_400_000 < kite.maximumDays[call.interval as '1m' | '1d']));
    const remoteCount = calls.length;
    const cached = await loadCQSHistory('^NSEI', '2026-05-01', '2026-10-30', 'cache', {
      ...dependencies, archive: new FileHistoryArchive(directory),
    });
    assert.equal(calls.length, remoteCount);
    assert.equal(credentialReads, 0);
    assert.deepEqual(cached.minuteBars, result.minuteBars);
    assert.equal(cached.provenance.archive?.requests, 0);
    assert.equal(cached.provenance.archive?.provider, 'kite');
    assert.ok(result.tradingDates.slice(0, 2).every(date => date < '2026-05-01'), 'Warmup is based on actual preceding trading sessions');
    const policy = { basis: 'provider-daily' as const, seedDate: '2026-01-01' };
    const full = await loadCQSHistory('^NSEI', '2026-05-01', '2026-10-30', 'cache', dependencies, policy);
    const overlap = verifyCQSRangeOverlap(full);
    assert.ok(overlap.length > 0);
    assert.ok(overlap.every(check => check.fullSnapshotsDiffering === 0 && check.flatDecisionsDiffering === 0));
    const shorter = await loadCQSHistory('^NSEI', '2026-08-03', '2026-10-30', 'cache', dependencies, policy);
    assert.deepEqual(shorter.dailyHistory, full.dailyHistory, 'Range changes must not move the daily macro seed');
    assert.equal(shorter.provenance.archive?.requests, 0);
    const fullPrepared = prepareCQSData(full), shortPrepared = prepareCQSData(shorter);
    for (const time of shortPrepared.decisionTimes) {
      assert.deepEqual(shortPrepared.snapshotAt(time)!.daily, fullPrepared.snapshotAt(time)!.daily);
      assert.deepEqual(shortPrepared.snapshotAt(time)!.weekly, fullPrepared.snapshotAt(time)!.weekly);
    }
    assert.equal(credentialReads, 0);
    assert.equal(calls.length, remoteCount);
    console.log(`CQS historical feature passed: ${result.tradingDates.length} sessions, ${result.minuteBars.length} synthetic minute bars; ${remoteCount} initial requests, zero requests/login on cached replay`);
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
