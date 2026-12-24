// @ts-check

import { createPausableTimer } from './pausableTimer.js';

/**
 * Actions that commit after a grace period unless undone, and all at once when the page goes away:
 * a delete held only in a timer is lost with the tab (#559).
 *
 * @param {import('./pausableTimer.js').Clock} clock
 */
export function createPendingActions(clock) {
  /** @type {Map<{ keys: string[], commit: () => unknown }, ReturnType<typeof createPausableTimer>>} */
  const pending = new Map();
  /** @type {Set<Promise<unknown>>} */
  const running = new Set();

  // Its timer is cancelled here and on undo, so an entry commits at most once.
  function commitNow([entry, timer]) {
    timer.cancel();
    pending.delete(entry);
    const run = Promise.resolve(entry.commit()).finally(() => running.delete(run));
    running.add(run);
    return run;
  }

  /**
   * @param {{ keys?: string[], commit: () => unknown, delayMs: number }} action `keys` name what
   *   the action is about, for pendingKeys
   * @returns {{ undo: () => boolean, pause: () => void, resume: () => void }} undo answers whether
   *   it still stopped the commit; pause and resume hold the grace period while the rider decides
   */
  function schedule({ keys = [], commit, delayMs }) {
    const entry = { keys, commit };
    const timer = createPausableTimer({
      callback: () => commitNow([entry, timer]),
      delayMs,
      clock,
    });
    pending.set(entry, timer);
    return {
      undo: () => {
        if (!pending.delete(entry)) return false;
        timer.cancel();
        return true;
      },
      pause: timer.pause,
      resume: timer.resume,
    };
  }

  return {
    schedule,
    /** Commits everything at once; resolves when all of it, and what ran before, has ended. */
    flushAll: () => {
      [...pending].forEach(commitNow);
      return Promise.allSettled(running);
    },
    /** Commits what is about any of these keys, and waits for it. @param {string[]} keys */
    flush: (keys) =>
      Promise.all(
        [...pending]
          .filter(([entry]) => entry.keys.some((key) => keys.includes(key)))
          .map(commitNow),
      ),
    /** Forgets what is pending; an undo then comes too late. */
    discardAll: () => {
      pending.forEach((timer) => timer.cancel());
      pending.clear();
    },
    hasPending: () => pending.size > 0,
    pendingKeys: () => new Set([...pending.keys()].flatMap((entry) => entry.keys)),
  };
}
