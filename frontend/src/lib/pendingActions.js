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

  // Its timer is cancelled here and on undo, so an entry commits at most once.
  function commitNow([entry, timer]) {
    timer.cancel();
    pending.delete(entry);
    return entry.commit();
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
    /** Commits everything at once; resolves when all of it is done. */
    flushAll: () => Promise.all([...pending].map(commitNow)),
    /** Commits what is about any of these keys, and waits for it. @param {string[]} keys */
    flush: (keys) =>
      Promise.all(
        [...pending]
          .filter(([entry]) => entry.keys.some((key) => keys.includes(key)))
          .map(commitNow),
      ),
    pendingKeys: () => new Set([...pending.keys()].flatMap((entry) => entry.keys)),
  };
}
