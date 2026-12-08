/** Read-only retries: one initial attempt and at most three retries. */
export async function retryHistoricalRead<T>(read: () => Promise<T>, canRetry: (error: unknown) => boolean): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await read(); }
    catch (error) {
      if (attempt >= 3 || !canRetry(error)) throw error;
      await new Promise(resolve => setTimeout(resolve, 500 * 2 ** attempt));
    }
  }
}

const queues = new Map<string, Promise<unknown>>();
const lastStarts = new Map<string, number>();

/** Shared across new archive clients for one key; never exposes the key in logs/files. */
export async function scheduleKiteHistoricalRead<T>(apiKey: string, read: () => Promise<T>): Promise<T> {
  const previous = queues.get(apiKey) ?? Promise.resolve();
  const result = previous.catch(() => undefined).then(async () => {
    const wait = Math.max(0, (lastStarts.get(apiKey) ?? 0) + 1000 - Date.now());
    if (wait) await new Promise(resolve => setTimeout(resolve, wait));
    lastStarts.set(apiKey, Date.now());
    return read();
  });
  queues.set(apiKey, result);
  try { return await result; }
  finally { if (queues.get(apiKey) === result) queues.delete(apiKey); }
}
