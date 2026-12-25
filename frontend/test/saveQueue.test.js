import { describe, it, expect, vi } from 'vitest';
import fc from 'fast-check';
import { createSaveQueue } from '../src/lib/saveQueue.js';

// A document of words. Adding one twice shows, so a change that is saved twice is found out.
const add = (word) => ({ add: word });
const erase = (word) => ({ erase: word });
function applyOperations(document, operations) {
  const skipped = [];
  let { words } = document;
  for (const operation of operations) {
    if (operation.add) words = [...words, operation.add];
    else if (words.includes(operation.erase)) words = words.filter((it) => it !== operation.erase);
    else skipped.push(operation);
  }
  return { document: { ...document, words }, skipped };
}

/** Saves and refuses as PUT and GET /collections/{id} do. */
function createServer() {
  let stored = { words: [], revision: 1 };
  const savedIds = [];
  let nextId = 0;
  return {
    // Unique over all pages and devices, as UUIDs are.
    newSaveId: () => `save-${(nextId += 1)}`,
    stored: () => stored,
    changeElsewhere(change) {
      stored = { words: change(stored.words), revision: stored.revision + 1 };
    },
    put({ saveId, revision, document }) {
      if (!savedIds.includes(saveId)) {
        if (revision !== stored.revision) return { status: 409, problem: 'changed' };
        stored = { words: document.words, revision: revision + 1 };
        savedIds.push(saveId);
      }
      return { answer: { revision: stored.revision } };
    },
    get: () => ({ answer: stored }),
  };
}

const NO_CONNECTION = { problem: 'no connection' };

function setUp({ server = createServer(), send, reload } = {}) {
  let timer = null;
  const kept = [];
  const states = [];
  const options = {
    document: server.stored(),
    send: vi.fn(send ?? (async (save) => server.put(save))),
    reload: vi.fn(reload ?? (async () => server.get())),
    applyOperations,
    schedule: vi.fn((callback, delayMs) => {
      expect(timer).toBeNull();
      const mine = { callback, delayMs };
      timer = mine;
      return () => {
        if (timer === mine) timer = null;
      };
    }),
    newSaveId: server.newSaveId,
    keep: (unsaved) => kept.push(structuredClone(unsaved)),
    onChange: () => states.push(queue.status().state),
    onMerge: vi.fn(),
  };
  const queue = createSaveQueue(options);
  return {
    queue,
    server,
    kept,
    states,
    ...options,
    delayMs: () => timer?.delayMs,
    /** Lets the time pass that the queue asked for, and what it then does. */
    async elapse() {
      const { callback } = timer;
      timer = null;
      callback();
      await settled();
    },
  };
}
const settled = () => new Promise((resolve) => setTimeout(resolve));
/** Answers in turn, the last one for good. */
const inTurn = (...answers) => {
  const rest = [...answers];
  return async (save) => (rest.length > 1 ? rest.shift() : rest[0])(save);
};
const wordsOf = (queue) => queue.status().document.words;

describe('createSaveQueue', () => {
  it('has nothing to save at first', async () => {
    const { queue, send, server } = setUp();
    expect(queue.status()).toEqual({ state: 'saved', problem: '', document: server.stored() });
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
    const { queue, elapse, onMerge } = setUp({
      server,
      send: inTurn(lost, (save) => server.put(save)),
    });
    queue.change(add('one'));
    await elapse();
    await elapse();
    expect(queue.status().state).toBe('saved');

    queue.change(add('two'));
    await elapse();

    expect(server.stored().words).toEqual(['one', 'theirs', 'two']);
    expect(wordsOf(queue)).toEqual(['one', 'theirs', 'two']);
    expect(onMerge).toHaveBeenCalledExactlyOnceWith({ skipped: [] });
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

describe('a session that ended', () => {
  it('waits for the sign-in with everything that changed', async () => {
    const { queue, server, send, delayMs, elapse } = setUp();
    send.mockResolvedValue({ status: 401, problem: 'sign in' });
    queue.change(add('one'));
    await elapse();
    expect(queue.status()).toMatchObject({ state: 'signedOut', problem: 'sign in' });
    queue.change(add('two'));
    expect(queue.status()).toMatchObject({ state: 'signedOut', problem: 'sign in' });
    expect(delayMs()).toBeUndefined();
    expect(send).toHaveBeenCalledTimes(1);

    send.mockImplementation(async (save) => server.put(save));
    expect(await queue.flush()).toBe(true);
    expect(server.stored().words).toEqual(['one', 'two']);
  });

  it('is not asked again before the sign-in when a flush was the first to find out', async () => {
    const { queue, delayMs } = setUp({ send: async () => ({ status: 401 }) });
    queue.change(add('one'));
    expect(await queue.flush()).toBe(false);
    expect(delayMs()).toBeUndefined();
  });

  it('is taken up by the page that is loaded after the sign-in', async () => {
    const server = createServer();
    const before = setUp({ server, send: async () => ({ status: 401 }) });
    before.queue.change(add('one'));
    await before.elapse();
    before.queue.change(add('two'));
    const after = setUp({ server });

    const saved = after.queue.resume(before.kept.at(-1));
    expect(wordsOf(after.queue)).toEqual(['one', 'two']);
    await saved;
    await after.queue.flush();

    expect(server.stored()).toEqual({ words: ['one', 'two'], revision: 3 });
    expect(after.kept.at(-1)).toBeNull();
  });

  it('is taken up without storing twice what had been stored', async () => {
    const server = createServer();
    const before = setUp({
      server,
      send: async (save) => {
        server.put(save);
        return NO_CONNECTION;
      },
    });
    before.queue.change(add('one'));
    await before.elapse();
    const after = setUp({ server });

    await after.queue.resume(before.kept.at(-1));

    expect(server.stored()).toEqual({ words: ['one'], revision: 2 });
    expect(after.queue.status().state).toBe('saved');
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

describe('what is kept for a page that goes away', () => {
  it('is every change without an answer, and nothing once all is saved', async () => {
    const { queue, kept, elapse } = setUp();
    queue.change(add('one'));
    expect(kept.at(-1)).toEqual({ sending: null, open: [add('one')] });
    await elapse();
    expect(kept).toContainEqual({
      sending: {
        saveId: 'save-1',
        revision: 1,
        document: { words: ['one'], revision: 1 },
        operations: [add('one')],
      },
      open: [],
    });
    expect(kept.at(-1)).toBeNull();
  });
});

describe('stop', () => {
  it('ends the waiting, and saves no more', async () => {
    const { queue, delayMs, send, kept } = setUp();
    queue.change(add('one'));
    queue.stop();
    expect(delayMs()).toBeUndefined();
    const keptBefore = kept.length;
    queue.change(add('two'));
    expect(delayMs()).toBeUndefined();
    await queue.flush();
    expect(send).not.toHaveBeenCalled();
    expect(kept).toHaveLength(keptBefore);
  });

  it.each([
    ['an answer', () => ({ answer: { revision: 2 } })],
    ['a failure', () => NO_CONNECTION],
  ])('lets %s on its way change nothing', async (_label, outcome) => {
    const { queue, delayMs, elapse, states } = setUp({
      send: async () => {
        queue.stop();
        return outcome();
      },
    });
    queue.change(add('one'));
    await elapse();
    expect(states.at(-1)).toBe('saving');
    expect(delayMs()).toBeUndefined();
  });

  it('merges nothing any more', async () => {
    const server = createServer();
    const { queue, onMerge, send } = setUp({
      server,
      reload: async () => {
        queue.stop();
        return server.get();
      },
    });
    queue.change(add('one'));
    server.changeElsewhere(() => ['theirs']);
    await queue.flush();
    expect(onMerge).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe('whatever happens on the way', () => {
  const event = fc.constantFrom('change', 'elapse', 'elsewhere', 'reopen');
  const fate = fc.constantFrom('answered', 'request lost', 'answer lost', 'outage', 'signed out');

  it('stores every change of every device once, in the order it was made', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(event, { maxLength: 25 }),
        fc.array(fate),
        async (events, fates) => {
          const server = createServer();
          const remaining = [...fates];
          const send = async (save) => {
            const next = remaining.shift() ?? 'answered';
            if (next === 'request lost') return NO_CONNECTION;
            if (next === 'outage') return { status: 503 };
            if (next === 'signed out') return { status: 401 };
            const answer = server.put(save);
            return next === 'answer lost' ? NO_CONNECTION : answer;
          };
          let page = setUp({ server, send });
          const mine = [];
          const theirs = [];
          for (const [index, name] of events.entries()) {
            if (name === 'change') {
              mine.push(`mine-${index}`);
              page.queue.change(add(`mine-${index}`));
            }
            if (name === 'elapse' && page.delayMs()) await page.elapse();
            if (name === 'elsewhere') {
              theirs.push(`theirs-${index}`);
              server.changeElsewhere((words) => [...words, `theirs-${index}`]);
            }
            if (name === 'reopen') {
              const unsaved = page.kept.at(-1);
              page.queue.stop();
              page = setUp({ server, send });
              if (unsaved) await page.queue.resume(unsaved);
            }
          }
          while (!(await page.queue.flush()));

          const { words } = server.stored();
          expect(words.filter((word) => word.startsWith('mine'))).toEqual(mine);
          expect(words.filter((word) => word.startsWith('theirs'))).toEqual(theirs);
          expect(words).toHaveLength(mine.length + theirs.length);
        },
      ),
    );
  });
});
