// @ts-check

import { isPassing } from './routeQueue.js';

/** @typedef {{ answer?: any, status?: number, problem?: string, retryAfterMs?: number }} Outcome as for the route queue */

const MOST_TRIES = 3;
const FIRST_RETRY_MS = 2000;
const TOO_MANY_REQUESTS = 429;

/**
 * Asks for one thing after the other at the pace the server allows: too many requests only make it
 * wait, a passing trouble is tried again, anything else ends it.
 *
 * @template Item
 * @param {Item[]} items
 * @param {{
 *   ask: (item: Item) => Promise<Outcome>, learn: (item: Item, answer: any) => void,
 *   pause: (delayMs: number) => Promise<void>, restMs: number, isWanted?: () => boolean,
 * }} way `restMs` until the server takes one more, where it does not say so itself; once it is not
 *   wanted any more, nothing is asked
 * @returns {Promise<{ problem: string, status: number }>} why an item stayed without an answer, '' and 0
 *   if none did; never a rejection of its own
 */
export async function askInTurn(items, { ask, learn, pause, restMs, isWanted = () => true }) {
  const waiting = [...items];
  let failures = 0;
  while (waiting.length > 0 && isWanted()) {
    const { answer, status = 0, problem = '', retryAfterMs = 0 } = await ask(waiting[0]);
    if (answer) {
      learn(/** @type {Item} */ (waiting.shift()), answer);
      failures = 0;
      continue;
    }
    if (status === TOO_MANY_REQUESTS) {
      await pause(retryAfterMs || restMs);
      continue;
    }
    failures += 1;
    if (!isPassing(status) || failures === MOST_TRIES) return { problem, status };
    await pause(FIRST_RETRY_MS * failures);
  }
  return { problem: '', status: 0 };
}
