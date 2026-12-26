import { expect, vi } from 'vitest';
import { createSaveQueue } from '../src/lib/saveQueue.js';

// A document of words. Adding one twice shows, so a change that is saved twice is found out.
export const add = (word) => ({ add: word });
export const erase = (word) => ({ erase: word });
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
export function createServer() {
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

export const NO_CONNECTION = { problem: 'no connection' };

export function setUp({ server = createServer(), send, reload } = {}) {
  let timer = null;
  const network = { isOffline: false };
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
    isOffline: () => network.isOffline,
    keep: (unsaved) => kept.push(structuredClone(unsaved)),
    onChange: () => states.push(queue.status().state),
    onMerge: vi.fn(),
  };
  const queue = createSaveQueue(options);
  return {
    queue,
    network,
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
export const settled = () => new Promise((resolve) => setTimeout(resolve));
/** Answers in turn, the last one for good. */
export const inTurn = (...answers) => {
  const rest = [...answers];
  return async (save) => (rest.length > 1 ? rest.shift() : rest[0])(save);
};
export const wordsOf = (queue) => queue.status().document.words;
