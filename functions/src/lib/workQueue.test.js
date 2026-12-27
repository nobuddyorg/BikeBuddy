'use strict';

const { createWorkQueue } = require('./workQueue');

// Work that finishes only when the test says so.
function controllableWork() {
  const pending = [];
  const run = vi.fn(
    (input) => new Promise((resolve, reject) => pending.push({ input, resolve, reject })),
  );
  return { pending, run };
}

describe('createWorkQueue', () => {
  it('runs at most maxConcurrent inputs and starts the next as one ends', async () => {
    const { pending, run } = controllableWork();
    const enqueue = createWorkQueue({ maxConcurrent: 2, run });

    const results = ['a', 'b', 'c'].map((input) => enqueue(input));
    expect(run.mock.calls).toEqual([['a'], ['b']]);

    pending[0].resolve('result a');
    await expect(results[0]).resolves.toBe('result a');
    expect(run.mock.calls).toEqual([['a'], ['b'], ['c']]);
  });

  it('frees the slot of a failed run as well', async () => {
    const { pending, run } = controllableWork();
    const enqueue = createWorkQueue({ maxConcurrent: 1, run });

    const first = enqueue('a');
    const second = enqueue('b');
    pending[0].reject(new Error('bad file'));

    await expect(first).rejects.toThrow('bad file');
    pending[1].resolve('result b');
    await expect(second).resolves.toBe('result b');
  });
});
