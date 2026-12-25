import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { NO_CONNECTION, add, createServer, erase, setUp, wordsOf } from './saveQueue.setup.js';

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

describe('a page loaded anew with unsaved changes', () => {
  const signedOut = async () => ({ status: 401 });

  it('shows what another device saved after a save whose answer got lost', async () => {
    const server = createServer();
    const before = setUp({
      server,
      send: async (save) => {
        server.put(save);
        return NO_CONNECTION;
      },
    });
    before.queue.change(add('mine'));
    await before.elapse();
    server.changeElsewhere((words) => [...words, 'theirs']);
    const after = setUp({ server });

    await after.queue.resume(before.kept.at(-1));

    expect(after.queue.status()).toEqual({
      state: 'saved',
      problem: '',
      document: server.stored(),
    });
    expect(wordsOf(after.queue)).toEqual(['mine', 'theirs']);
  });

  it('names the changes that no longer fit, and saves the others', async () => {
    const server = createServer();
    server.changeElsewhere(() => ['old']);
    const before = setUp({ server, send: signedOut });
    before.queue.change(erase('old'));
    before.queue.change(add('mine'));
    server.changeElsewhere(() => ['theirs']);
    const after = setUp({ server });

    await after.queue.resume(before.kept.at(-1));

    expect(after.onMerge).toHaveBeenCalledExactlyOnceWith({ skipped: [erase('old')] });
    expect(server.stored().words).toEqual(['theirs', 'mine']);
    expect(after.send).toHaveBeenCalledTimes(1);
  });

  it('has nothing to save when none of them fits any more', async () => {
    const server = createServer();
    server.changeElsewhere(() => ['old']);
    const before = setUp({ server, send: signedOut });
    before.queue.change(erase('old'));
    server.changeElsewhere(() => []);
    const after = setUp({ server });

    await after.queue.resume(before.kept.at(-1));

    expect(after.onMerge).toHaveBeenCalledExactlyOnceWith({ skipped: [erase('old')] });
    expect(after.send).not.toHaveBeenCalled();
    expect(after.kept).toEqual([null]);
    expect(after.states).toEqual(['saved']);
  });

  it('says nothing of another device when every change still fits', async () => {
    const server = createServer();
    const before = setUp({ server, send: signedOut });
    before.queue.change(add('mine'));
    const after = setUp({ server });
    await after.queue.resume(before.kept.at(-1));
    expect(after.onMerge).not.toHaveBeenCalled();
    expect(after.states).toEqual(['saving', 'saved']);
    expect(server.stored().words).toEqual(['mine']);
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
