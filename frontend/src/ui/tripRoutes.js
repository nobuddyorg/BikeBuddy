// The routes of the open trip, asked for one after the other, the selected day first.
import { createRouteQueue } from '../lib/routeQueue.js';
import { missingRoutes } from '../lib/tripRoutes.js';
import { state } from './state.js';
import { announce, TRIP_CHANGED } from './events.js';
import { requestDayRoute } from './tripRequests.js';
import { learnRoute, routes, saving } from './tripStore.js';

const NOTHING_WANTED = '[]';

/** @type {ReturnType<typeof createRouteQueue> | undefined} */
let queue;
// What the queue was given last, as it announces each of its steps and is asked again then.
let wanted = NOTHING_WANTED;

const createQueue = (tripId) =>
  createRouteQueue({
    ask: ({ dayId }) => requestDayRoute(tripId, { dayId }),
    schedule: (callback, delayMs) => {
      const timer = setTimeout(callback, delayMs);
      return () => clearTimeout(timer);
    },
    onRoute: (route) => learnRoute(tripId, route),
    onChange: () => {
      if (tripId === state.openCollectionId) announce(TRIP_CHANGED);
    },
  });

/** What is still missing of the open trip. The API knows only what is saved, so it waits for that. */
export function askForRoutes() {
  if (saving().state !== 'saved') return;
  const { openCollectionId, openDayId } = state;
  const missing = missingRoutes(routes(), { selectedDayId: openDayId });
  const key = JSON.stringify(missing);
  if (key === wanted) return;
  wanted = key;
  queue ??= createQueue(openCollectionId);
  queue.select(openDayId);
  queue.want(missing);
}

/**
 * How far the calculation of a day is: `state` is '' where it has its route or none is asked for yet,
 * 'failed' where only "Try again" helps, with a `problem` that is ready to show, or ''.
 *
 * @param {string} dayId @returns {import('../lib/routeQueue.js').Status}
 */
export const routeStatus = (dayId) => queue?.status(dayId) ?? { state: '', problem: '' };

/** Asks once more for a day that was given up. @param {string} dayId */
export const retryRoute = (dayId) => queue?.retry(dayId);

/** For the panel that closes. */
export function stopAskingForRoutes() {
  queue?.stop();
  queue = undefined;
  wanted = NOTHING_WANTED;
}
