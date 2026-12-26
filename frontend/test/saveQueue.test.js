import { describe, it, expect } from 'vitest';
import {
  NO_CONNECTION,
  add,
  createServer,
  erase,
  inTurn,
  setUp,
  settled,
  wordsOf,
} from './saveQueue.setup.js';

describe('createSaveQueue', () => {
  it('has nothing to save at first', async () => {
    const { queue, send, server } = setUp();
    expect(queue.status()).toEqual({
      ...{ state: 'saved', problem: '', document: server.stored() },
      ...{ revision: 1, unsaved: 0 },
    });
    expect(await queue.flush()).toBe(true);
    expect(send).not.toHaveBeenCalled();
  });

  it('shows a change at once, and saves a while after the last one', async () => {
    const { queue, server, send, delayMs, elapse, states, schedule } = setUp();

    expect(queue.change(add('one'))).toBe(true);
    expect(queue.change(add('two'))).toBe(true);

    expect(wordsOf(queue)).toEqual(['one', 'two']);
    expect(send).not.toHaveBeenCalled();
    expect(delayMs()).toBe(800);
    expect(schedule).toHaveBeenCalledTimes(2);
    await elapse();
    expect(send).toHaveBeenCalledExactlyOnceWith({
      saveId: 'save-1',
      revision: 1,
      document: { words: ['one', 'two'], revision: 1 },
    });
    expect(server.stored()).toEqual({ words: ['one', 'two'], revision: 2 });
    expect(states.at(-1)).toBe('saved');
    expect(states).toContain('saving');
    expect(delayMs()).toBeUndefined();
  });

  it('refuses a change that is not possible', () => {
    const { queue, kept, delayMs } = setUp();
    expect(queue.change(erase('nothing'))).toBe(false);
    expect(queue.status().state).toBe('saved');
    expect([kept, delayMs()]).toEqual([[], undefined]);
  });

  it('sends one request at a time, and what changed meanwhile with the next', async () => {
    let answer;
    const { queue, server, send, delayMs, elapse } = setUp({
      send: (save) =>
        new Promise((resolve) => {
          answer = () => resolve(server.put(save));
        }),
    });
    queue.change(add('one'));
    await elapse();
    queue.change(add('two'));
    const flushed = queue.flush();
    await settled();

    expect(queue.status().state).toBe('saving');
    expect(delayMs()).toBeUndefined();
    expect(send).toHaveBeenCalledTimes(1);
    answer();
    await settled();
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.lastCall[0]).toMatchObject({ saveId: 'save-2', revision: 2 });
    answer();
    expect(await flushed).toBe(true);
    expect(server.stored()).toEqual({ words: ['one', 'two'], revision: 3 });
  });

  it('waits again before it saves what changed during a save', async () => {
    const { queue, server, delayMs, elapse } = setUp();
    queue.change(add('one'));
    const saved = elapse();
    queue.change(add('two'));
    await saved;

    expect(queue.status().state).toBe('open');
    expect(delayMs()).toBe(800);
    expect(server.stored().words).toEqual(['one']);
    await elapse();
    expect(server.stored().words).toEqual(['one', 'two']);
  });
});

describe('a save without an answer', () => {
  it('is sent again as it was, and not stored twice', async () => {
    const server = createServer();
    const lost = async (save) => {
      server.put(save);
      return NO_CONNECTION;
    };
    const { queue, send, delayMs, elapse, reload } = setUp({
      server,
      send: inTurn(lost, (save) => server.put(save)),
    });
    queue.change(add('one'));
    await elapse();
    expect(queue.status()).toMatchObject({ state: 'retrying', problem: 'no connection' });
    queue.change(add('two'));
    expect(queue.status()).toMatchObject({ state: 'retrying', problem: 'no connection' });
    expect(delayMs()).toBe(2000);

    await elapse();

    expect(send.mock.calls[1]).toEqual(send.mock.calls[0]);
    expect(server.stored()).toEqual({ words: ['one'], revision: 2 });
    expect(queue.status()).toMatchObject({ state: 'open', problem: '' });
    await elapse();
    expect(server.stored()).toEqual({ words: ['one', 'two'], revision: 3 });
    expect(reload).not.toHaveBeenCalled();
  });

  it('does not undo what another device saved before it was sent again', async () => {
    const server = createServer();
    const lost = async (save) => {
      server.put(save);
      server.changeElsewhere((words) => [...words, 'theirs']);
      return NO_CONNECTION;
    };
    const { queue, elapse, onMerge, reload } = setUp({
      server,
      send: inTurn(lost, (save) => server.put(save)),
    });
    queue.change(add('one'));
    await elapse();
    await elapse();
    // Saved, and shown as it is now, not as it was when it was sent.
    expect(queue.status()).toMatchObject({ state: 'saved', document: server.stored() });
    expect(server.stored().words).toEqual(['one', 'theirs']);
    expect(onMerge).toHaveBeenCalledExactlyOnceWith({ skipped: [] });

    queue.change(add('two'));
    await elapse();

    expect(server.stored().words).toEqual(['one', 'theirs', 'two']);
    expect(wordsOf(queue)).toEqual(['one', 'theirs', 'two']);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('is saved also when what another device saved after it cannot be loaded', async () => {
    const server = createServer();
    const lost = async (save) => {
      server.put(save);
      server.changeElsewhere((words) => [...words, 'theirs']);
      return NO_CONNECTION;
    };
    const { queue, elapse, onMerge, delayMs } = setUp({
      server,
      send: inTurn(lost, (save) => server.put(save)),
      reload: inTurn(
        () => NO_CONNECTION,
        () => server.get(),
      ),
    });
    queue.change(add('one'));
    await elapse();
    await elapse();
    expect(queue.status()).toMatchObject({ state: 'saved', problem: '' });
    expect([delayMs(), onMerge.mock.calls]).toEqual([undefined, []]);

    queue.change(add('two'));
    await elapse();
    expect(server.stored().words).toEqual(['one', 'theirs', 'two']);
    expect(wordsOf(queue)).toEqual(['one', 'theirs', 'two']);
  });

  it.each([
    ['no connection', undefined],
    ['a time-out', 408],
    ['too many requests', 429],
    ['a failure', 500],
    ['an outage', 503],
  ])('is tried again after %s, ever more slowly', async (_label, status) => {
    const { queue, delayMs, elapse, server, send } = setUp();
    send.mockResolvedValue({ status, problem: 'later' });
    queue.change(add('one'));
    const delays = [];
    for (let turn = 0; turn < 7; turn += 1) {
      await elapse();
      delays.push(delayMs());
    }
    expect(delays).toEqual([2000, 4000, 8000, 16_000, 32_000, 60_000, 60_000]);

    send.mockImplementation(async (save) => server.put(save));
    await elapse();
    expect(queue.status()).toMatchObject({ state: 'saved', problem: '' });

    send.mockResolvedValue({ status, problem: 'later' });
    queue.change(add('two'));
    await elapse();
    expect(delayMs()).toBe(2000);
  });

  it('waits as long as the API asks', async () => {
    const { queue, delayMs, elapse } = setUp({
      send: inTurn(
        () => ({ status: 429, retryAfterMs: 12_000 }),
        () => ({ status: 429, retryAfterMs: 1000 }),
      ),
    });
    queue.change(add('one'));
    await elapse();
    expect(delayMs()).toBe(12_000);
    await elapse();
    expect(delayMs()).toBe(4000);
  });

  it('is sent at once on a flush, which tells that it failed', async () => {
    const { queue, send } = setUp({ send: async () => NO_CONNECTION });
    queue.change(add('one'));
    expect(await queue.flush()).toBe(false);
    expect(await queue.flush()).toBe(false);
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe('a document that another device has changed', () => {
  it('is loaded again, changed again and saved', async () => {
    const { queue, server, onMerge, send } = setUp();
    queue.change(add('mine'));
    server.changeElsewhere(() => ['theirs']);

    expect(await queue.flush()).toBe(true);

    expect(server.stored()).toEqual({ words: ['theirs', 'mine'], revision: 3 });
    expect(queue.status().document.words).toEqual(['theirs', 'mine']);
    expect(onMerge).toHaveBeenCalledExactlyOnceWith({ skipped: [] });
    expect(send.mock.lastCall[0]).toMatchObject({ saveId: 'save-2', revision: 2 });
  });

  it('is saved with what still fits, and names what does not', async () => {
    const { queue, server, onMerge } = setUp();
    server.changeElsewhere(() => ['old']);
    const second = setUp({ server });
    expect(queue.change(erase('old'))).toBe(false);
    second.queue.change(erase('old'));
    second.queue.change(add('mine'));
    server.changeElsewhere(() => ['theirs']);

    expect(await second.queue.flush()).toBe(true);

    expect(server.stored().words).toEqual(['theirs', 'mine']);
    expect(second.onMerge).toHaveBeenCalledExactlyOnceWith({ skipped: [erase('old')] });
    expect(onMerge).not.toHaveBeenCalled();
    // What was skipped does not come back with the next save.
    second.queue.change(add('more'));
    await second.queue.flush();
    expect(server.stored().words).toEqual(['theirs', 'mine', 'more']);
  });

  it('is not saved again when nothing is left to save', async () => {
    const server = createServer();
    server.changeElsewhere(() => ['old']);
    const { queue, send, kept, onMerge } = setUp({ server });
    queue.change(erase('old'));
    server.changeElsewhere(() => []);

    expect(await queue.flush()).toBe(true);

    expect(send).toHaveBeenCalledTimes(1);
    expect(onMerge).toHaveBeenCalledExactlyOnceWith({ skipped: [erase('old')] });
    expect(kept.at(-1)).toBeNull();
    expect(queue.status()).toMatchObject({ state: 'saved', document: server.stored() });
  });

  it('keeps what the rider changes while it loads', async () => {
    const server = createServer();
    const { queue } = setUp({
      server,
      reload: async () => {
        queue.change(add('late'));
        return server.get();
      },
    });
    queue.change(add('mine'));
    server.changeElsewhere(() => ['theirs']);

    await queue.flush();

    expect(server.stored().words).toEqual(['theirs', 'mine', 'late']);
  });

  it('is left for later when it changes yet again, instead of asking on and on', async () => {
    const server = createServer();
    const { queue, send, reload, delayMs, elapse } = setUp({
      server,
      send: async (save) => {
        if (send.mock.calls.length <= 2) server.changeElsewhere((words) => [...words, 'theirs']);
        return server.put(save);
      },
    });
    queue.change(add('mine'));
    await elapse();

    expect(queue.status()).toMatchObject({ state: 'retrying', problem: 'changed' });
    expect([send.mock.calls.length, reload.mock.calls.length, delayMs()]).toEqual([2, 1, 2000]);
    await elapse();
    expect(server.stored().words).toEqual(['theirs', 'theirs', 'mine']);
  });

  it('is tried again when it cannot be loaded', async () => {
    const server = createServer();
    const { queue, elapse } = setUp({
      server,
      reload: inTurn(
        () => NO_CONNECTION,
        () => server.get(),
      ),
    });
    queue.change(add('mine'));
    server.changeElsewhere(() => ['theirs']);
    await elapse();
    expect(queue.status()).toMatchObject({ state: 'retrying', document: { words: ['mine'] } });
    await elapse();
    expect(server.stored().words).toEqual(['theirs', 'mine']);
  });
});

describe('a save that is refused for good', () => {
  it.each([400, 403, 410, 499])('waits for the next change after a %i', async (status) => {
    const server = createServer();
    const { queue, delayMs, elapse, send } = setUp({
      server,
      send: inTurn(
        () => ({ status, problem: 'too long' }),
        (save) => server.put(save),
      ),
    });
    queue.change(add('one'));
    await elapse();
    expect(queue.status()).toMatchObject({ state: 'refused', problem: 'too long' });
    expect(delayMs()).toBeUndefined();

    queue.change(add('two'));

    expect(queue.status()).toMatchObject({ state: 'open', problem: '' });
    expect(delayMs()).toBe(800);
    await elapse();
    expect(send.mock.lastCall[0].saveId).toBe('save-2');
    expect(server.stored()).toEqual({ words: ['one', 'two'], revision: 2 });
  });

  it('is over when the document was deleted elsewhere', async () => {
    const { queue, kept, delayMs, elapse } = setUp({
      send: async () => ({ status: 404, problem: 'gone' }),
    });
    queue.change(add('one'));
    await elapse();
    expect(queue.status()).toMatchObject({ state: 'gone', problem: 'gone' });
    expect(kept.at(-1)).toBeNull();
    expect(delayMs()).toBeUndefined();
    expect(queue.change(add('two'))).toBe(false);
    expect(wordsOf(queue)).toEqual(['one']);
    expect(await queue.flush()).toBe(false);
  });
});
