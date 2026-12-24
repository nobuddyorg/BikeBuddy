'use strict';

const { createRiderSlots } = require('./riderSlots');

const REFUSAL = { status: 429 };

/** Work that runs until `finish` or `fail` is called. */
function pendingWork() {
  const { promise, resolve, reject } = Promise.withResolvers();
  return { work: vi.fn(() => promise), finish: resolve, fail: reject };
}

describe('createRiderSlots', () => {
  it('answers with what the work answers', async () => {
    const slots = createRiderSlots(1);

    expect(await slots.run('u1', { work: async () => 'done', refusal: REFUSAL })).toBe('done');
  });

  it('refuses the request past the limit without starting its work', async () => {
    const slots = createRiderSlots(2);
    const [first, second, third] = [pendingWork(), pendingWork(), pendingWork()];
    slots.run('u1', { work: first.work, refusal: REFUSAL });
    slots.run('u1', { work: second.work, refusal: REFUSAL });

    expect(await slots.run('u1', { work: third.work, refusal: REFUSAL })).toBe(REFUSAL);
    expect(first.work).toHaveBeenCalledTimes(1);
    expect(second.work).toHaveBeenCalledTimes(1);
    expect(third.work).not.toHaveBeenCalled();
  });

  it('counts each rider alone, and gives back only the slot of the one who finished', async () => {
    const slots = createRiderSlots(1);
    const [mine, theirs] = [pendingWork(), pendingWork()];
    slots.run('u1', { work: mine.work, refusal: REFUSAL });
    const other = slots.run('u2', { work: theirs.work, refusal: REFUSAL });
    expect(theirs.work).toHaveBeenCalledTimes(1);

    theirs.finish('theirs');
    expect(await other).toBe('theirs');

    const again = { work: async () => 'again', refusal: REFUSAL };
    expect(await slots.run('u1', again)).toBe(REFUSAL);
    expect(await slots.run('u2', again)).toBe('again');
  });

  it('gives the slot back when the work fails, and passes the failure on', async () => {
    const slots = createRiderSlots(1);
    const failing = pendingWork();
    const running = slots.run('u1', { work: failing.work, refusal: REFUSAL });
    failing.fail(new Error('a bug'));

    await expect(running).rejects.toThrow('a bug');
    expect(await slots.run('u1', { work: async () => 'again', refusal: REFUSAL })).toBe('again');
  });
});
