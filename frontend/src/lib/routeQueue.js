// @ts-check

/** @typedef {{ dayId: string, routeId: string }} Wish the day of the stored trip, and the route it has to have */
/**
 * @typedef {{ answer?: { routeId: string }, status?: number, problem?: string, retryAfterMs?: number }} Outcome
 *   as for the save queue: an answer, or the status and the message of a refusal; neither without a
 *   connection. Never a rejection.
 */
/** @typedef {{ state: '' | 'waiting' | 'asking' | 'failed', problem: string }} Status '' for a day without a wish */
/** @typedef {{ problem: string, isOutage: boolean }} Failure `isOutage` where nothing is wrong with the route itself */

const MOST_TRIES = 3;
const FIRST_RETRY_MS = 2000;
const NO_CONNECTION = 0;
const REQUEST_TIMEOUT = 408;
const TOO_MANY_REQUESTS = 429;
const SERVICE_UNAVAILABLE = 503;

// The browser may not read when the API wants to be asked again. First another route of the rider may
// be in the way for a moment; then the allowance is used up, which gives one route every 30 seconds.
const ALLOWANCE_PAUSES_MS = [5000, 30_000];

/** Whether to try again: no answer, or a trouble of the server's. */
export const isPassing = (/** @type {number} */ status) =>
  status < 400 || status >= 500 || status === REQUEST_TIMEOUT;

const isOutage = (/** @type {number} */ status) =>
  status === NO_CONNECTION || status === SERVICE_UNAVAILABLE;

/**
 * Asks for the routes of a trip's days one after the other, the selected day first: the routing
 * server is asked once a second for all riders. While it is down, or the page is offline, no day is
 * asked for in vain: all are given up with the first, and come back with the first that is retried.
 *
 * @param {{
 *   ask: (wish: Wish) => Promise<Outcome>,
 *   schedule: (callback: () => void, delayMs: number) => () => void,
 *   onRoute: (route: any) => void,
 *   onChange: () => void,
 *   onPause: (delayMs: number) => void,
 * }} options `schedule` answers how to cancel; `onChange` hears of a new status of any day, `onPause`
 *   of the time until it goes on by itself once the rider has asked for too much
 */
export function createRouteQueue({ ask, schedule, onRoute, onChange, onPause }) {
  /** @type {Wish[]} */
  let wishes = [];
  /** @type {string | undefined} */
  let selectedDayId;
  /** @type {string | undefined} */
  let retriedDayId;
  /** @type {Map<string, Failure>} by route, of those that were given up */
  const failed = new Map();
  /** @type {Map<string, number>} */
  const tries = new Map();
  let refusedInARow = 0;
  /** @type {Wish | null} */
  let asking = null;
  /** @type {(() => void) | null} */
  let cancelPause = null;

  const isWanted = (/** @type {string} */ routeId) =>
    wishes.some((wish) => wish.routeId === routeId);

  const openWishes = () => wishes.filter(({ routeId }) => !failed.has(routeId));

  function next() {
    const open = openWishes();
    const ofDay = (/** @type {string | undefined} */ wanted) =>
      open.find(({ dayId }) => dayId === wanted);
    return ofDay(retriedDayId) ?? ofDay(selectedDayId) ?? open[0];
  }

  /** @param {string} routeId @param {Failure} [failure] */
  function giveUp(routeId, failure = { problem: '', isOutage: false }) {
    failed.set(routeId, failure);
    tries.delete(routeId);
  }

  function pause(/** @type {number} */ delayMs) {
    cancelPause = schedule(() => {
      cancelPause = null;
      proceed();
    }, delayMs);
  }

  function pauseForAllowance(/** @type {number} */ askedMs) {
    const usualMs = ALLOWANCE_PAUSES_MS[Math.min(refusedInARow, ALLOWANCE_PAUSES_MS.length - 1)];
    refusedInARow += 1;
    pause(askedMs || usualMs);
    onPause(askedMs || usualMs);
  }

  /** @param {string} routeId @param {Outcome} outcome */
  function settleRefusal(routeId, { status = NO_CONNECTION, problem = '', retryAfterMs = 0 }) {
    // Too many requests say nothing about this route: its turn just comes later.
    if (status === TOO_MANY_REQUESTS) return pauseForAllowance(retryAfterMs);
    if (!isPassing(status)) return giveUp(routeId, { problem, isOutage: false });
    const tried = (tries.get(routeId) ?? 0) + 1;
    if (tried < MOST_TRIES) {
      tries.set(routeId, tried);
      return pause(Math.max(retryAfterMs, FIRST_RETRY_MS * 2 ** (tried - 1)));
    }
    const failure = { problem, isOutage: isOutage(status) };
    const givenUp = failure.isOutage ? openWishes().map((wish) => wish.routeId) : [routeId];
    return givenUp.forEach((id) => giveUp(id, failure));
  }

  /** @param {string} routeId @param {Outcome} outcome */
  function settle(routeId, outcome) {
    const { answer } = outcome;
    if (answer) refusedInARow = 0;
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
    retriedDayId = undefined;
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
      for (const routeId of [...failed.keys()]) if (!isWanted(routeId)) failed.delete(routeId);
      onChange();
      proceed();
    },

    /** The route of this day comes next. @param {string} dayId */
    select(dayId) {
      selectedDayId = dayId;
    },

    /** Asks once more for a day that was given up, and for all the outage has stopped. @param {string} dayId */
    retry(dayId) {
      const wish = wishes.find((one) => one.dayId === dayId);
      if (!wish) return;
      retriedDayId = dayId;
      failed.delete(wish.routeId);
      for (const [routeId, { isOutage: isStopped }] of [...failed]) {
        if (isStopped) failed.delete(routeId);
      }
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
      const failure = failed.get(wish.routeId);
      if (failure) return { state: 'failed', problem: failure.problem };
      return { state: asking?.routeId === wish.routeId ? 'asking' : 'waiting', problem: '' };
    },

    /** Whether the days wait for a server or a connection that is not there. */
    isDown: () => [...failed.values()].some((failure) => failure.isOutage),
  };
}

const STEP_SECONDS = 10;
const LAST_STEP_SECONDS = 5;

/** A wait in steps, for a sentence that is read out with each change. @param {number} ms */
export function aboutSeconds(ms) {
  const seconds = ms / 1000;
  if (seconds <= LAST_STEP_SECONDS) return LAST_STEP_SECONDS;
  return Math.ceil(seconds / STEP_SECONDS) * STEP_SECONDS;
}
