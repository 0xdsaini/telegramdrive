/** Telegram Web A/K: parallel file workers (src/config.ts, apiFileManager activeDelta pipeline) */
export const DOWNLOAD_WORKERS = 16;
export const UPLOAD_WORKERS = 16;

import { throwIfAborted } from '../utils/transferAbort';

/**
 * Run async tasks with a fixed worker pool (telegram-tt GramJS downloadMedia workers).
 * @param {unknown[]} items
 * @param {(item: unknown, index: number) => Promise<unknown>} fn
 * @param {number} [workers]
 * @param {AbortSignal} [signal]
 */
export async function runWithWorkerPool(items, fn, workers = DOWNLOAD_WORKERS, signal) {
  if (!items.length) return [];
  const results = new Array(items.length);
  let cursor = 0;
  const poolSize = Math.min(workers, items.length);

  async function drain() {
    while (cursor < items.length) {
      throwIfAborted(signal);
      const index = cursor++;
      results[index] = await fn(items[index], index);
      throwIfAborted(signal);
    }
  }

  await Promise.all(Array.from({ length: poolSize }, () => drain()));
  return results;
}