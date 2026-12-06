import { runWithWorkerPool } from './downloadConcurrency';

describe('runWithWorkerPool', () => {
  it('runs every item with a single worker', async () => {
    const out = [];
    await runWithWorkerPool(
      [1, 2, 3],
      async (item) => {
        out.push(item);
        return item * 2;
      },
      1,
    );
    expect(out).toEqual([1, 2, 3]);
  });

  it('stops and throws when the abort signal fires', async () => {
    const ac = new AbortController();
    let started = 0;

    const run = runWithWorkerPool(
      [1, 2, 3, 4, 5],
      async (item) => {
        started += 1;
        await new Promise((r) => setTimeout(r, 30));
        if (started === 2) {
          ac.abort();
        }
        return item;
      },
      1,
      ac.signal,
    );

    await expect(run).rejects.toMatchObject({ name: 'AbortError', message: 'Transfer aborted' });
    expect(started).toBeLessThan(5);
    expect(started).toBeGreaterThanOrEqual(2);
  });

  it('throws before picking the next item when already aborted', async () => {
    const ac = new AbortController();
    ac.abort();
    await expect(
      runWithWorkerPool([1], async (n) => n, 1, ac.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});