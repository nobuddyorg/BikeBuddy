// @ts-check

/** @typedef {{ dayId: string, routeId: string }} Wish the day of the stored trip, and the route it has to have */
/**
 * @typedef {{ answer?: { routeId: string }, status?: number, problem?: string, retryAfterMs?: number }} Outcome
 *   as for the save queue: an answer, or the status and the message of a refusal; neither without a
 *   connection. Never a rejection.
 */
/** @typedef {{ state: '' | 'waiting' | 'asking' | 'failed', problem: string }} Status '' for a day without a wish */

const MOST_TRIES = 3;
const FIRST_RETRY_MS = 2000;
const REQUEST_TIMEOUT = 408;
const TOO_MANY_REQUESTS = 429;

/** Whether to try again: no answer, or a trouble of the server's. */
export const isPassing = (/** @type {number} */ status) =>
  status < 400 || status >= 500 || status === REQUEST_TIMEOUT;

/**
 * Asks for the routes of a trip's days one after the other, the selected day first: the routing
 * server is asked once a second for all riders.
 *
 * @param {{
 *   ask: (wish: Wish) => Promise<Outcome>,
 *   schedule: (callback: () => void, delayMs: number) => () => void,
 *   onRoute: (route: any) => void,
 *   onChange: () => void,
 * }} options `schedule` answers how to cancel; `onChange` hears of a new status of any day
 */
export function createRouteQueue({ ask, schedule, onRoute, onChange }) {
  /** @type {Wish[]} */
  let wishes = [];
  /** @type {string | undefined} */
  let selectedDayId;
  /** @type {Map<string, string>} the message of each route that was given up */
  const problems = new Map();
  /** @type {Map<string, number>} */
  const failures = new Map();
  /** @type {Wish | null} */
  let asking = null;
  /** @type {(() => void) | null} */
  let cancelPause = null;

  const isWanted = (/** @type {string} */ routeId) =>
    wishes.some((wish) => wish.routeId === routeId);

  function next() {
    const open = wishes.filter(({ routeId }) => !problems.has(routeId));
    return open.find(({ dayId }) => dayId === selectedDayId) ?? open[0];
  }

  function giveUp(/** @type {string} */ routeId, problem = '') {
    problems.set(routeId, problem);
    failures.delete(routeId);
  }

  function pause(/** @type {number} */ delayMs) {
    cancelPause = schedule(() => {
      cancelPause = null;
      proceed();
    }, delayMs);
  }

  /** @param {string} routeId @param {Outcome} outcome */
  function settleRefusal(routeId, { status = 0, problem, retryAfterMs = 0 }) {
    const failed = (failures.get(routeId) ?? 0) + 1;
    const delayMs = Math.max(retryAfterMs, FIRST_RETRY_MS * 2 ** (failed - 1));
    // Too many requests say nothing about this route: its turn just comes later.
    if (status === TOO_MANY_REQUESTS) return pause(retryAfterMs || FIRST_RETRY_MS);
    if (!isPassing(status) || failed === MOST_TRIES) return giveUp(routeId, problem);
    failures.set(routeId, failed);
    return pause(delayMs);
  }

  /** @param {string} routeId @param {Outcome} outcome */
  function settle(routeId, outcome) {
    const { answer } = outcome;
    // Nobody waits for it any more: the trip has changed, or another one is open.
    if (!isWanted(routeId)) return;
    if (!answer) {
      settleRefusal(routeId, outcome);
      return;
    }
    if (answer.routeId === routeId) {
      wishes = wishes.filter((wish) => wish.routeId !== routeId);
      onRoute(answer);
      return;
    }
    // The stored trip is another one than on screen, so asking again would answer the same.
    giveUp(routeId);
  }

  async function proceed() {
    const wish = next();
    if (asking || cancelPause || !wish) return;
    asking = wish;
    onChange();
    const outcome = await ask(wish);
    asking = null;
    settle(wish.routeId, outcome);
    onChange();
    proceed();
  }

  return {
    /** What is still missing, in the order of the days; it takes the place of what was wanted before. @param {Wish[]} missing */
    want(missing) {
      wishes = missing;
      for (const routeId of [...problems.keys()]) if (!isWanted(routeId)) problems.delete(routeId);
      onChange();
      proceed();
    },

    /** The route of this day comes next. @param {string} dayId */
    select(dayId) {
      selectedDayId = dayId;
    },

    /** Asks once more for a day that was given up. @param {string} dayId */
    retry(dayId) {
      const wish = wishes.find((one) => one.dayId === dayId);
      if (!wish) return;
      problems.delete(wish.routeId);
      onChange();
      proceed();
    },

    /** For good, as when the trip is closed. */
    stop() {
      wishes = [];
      cancelPause?.();
    },

    /** @param {string} dayId @returns {Status} */
    status(dayId) {
      const wish = wishes.find((one) => one.dayId === dayId);
      if (!wish) return { state: '', problem: '' };
      const problem = problems.get(wish.routeId);
      if (problem !== undefined) return { state: 'failed', problem };
      return { state: asking?.routeId === wish.routeId ? 'asking' : 'waiting', problem: '' };
    },
  };
}
