// The routes of the open trip, asked for one after the other, the selected day first, and what there is
// to say while they are missing.
import { aboutSeconds, createRouteQueue } from '../lib/routeQueue.js';
import { missingRoutes } from '../lib/tripRoutes.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import { announce, TRIP_CHANGED } from './events.js';
import * as dom from './tripDom.js';
import { calculateDayRoute, requestDayRoute } from './tripRequests.js';
import { offline } from './offlineState.js';
import { learnRoute, routes, saving } from './tripStore.js';

const t = i18n.t;

const NOTHING_WANTED = '[]';
const TICK_MS = 1000;

/** @type {ReturnType<typeof createRouteQueue> | undefined} */
let queue;
// What the queue was given last, as it announces each of its steps and is asked again then.
let wanted = NOTHING_WANTED;
let goesOnAtMs = 0;
let ticking;

function statusText() {
  if (!queue || wanted === NOTHING_WANTED) return '';
  if (queue.isDown()) return t('trip.routesDown');
  const leftMs = goesOnAtMs - Date.now();
  return leftMs > 0 ? t('trip.waitSeconds', { count: aboutSeconds(leftMs) }) : '';
}

function renderStatus() {
  const text = statusText();
  // Written again, a screen reader would say it again.
  if (dom.tripRouteStatus.textContent !== text) dom.tripRouteStatus.textContent = text;
  if (goesOnAtMs <= Date.now()) clearInterval(ticking);
}

function waitFor(delayMs) {
  goesOnAtMs = Date.now() + delayMs;
  clearInterval(ticking);
  ticking = setInterval(renderStatus, TICK_MS);
}

let isAnnounced = false;

/** The queue takes several steps at once, and each announcement draws the whole trip. */
function announceSoon(tripId) {
  if (isAnnounced) return;
  isAnnounced = true;
  queueMicrotask(() => {
    isAnnounced = false;
    if (tripId === state.openCollectionId) announce(TRIP_CHANGED);
  });
}

/** Only its points can be missing then. */
const isStored = (dayId) => routes().get(dayId)?.route !== undefined;

const createQueue = (tripId) =>
  createRouteQueue({
    ask({ dayId }) {
      const ask = isStored(dayId) ? requestDayRoute : calculateDayRoute;
      return ask(tripId, { dayId });
    },
    schedule: (callback, delayMs) => {
      const timer = setTimeout(callback, delayMs);
      return () => clearTimeout(timer);
    },
    onRoute: (route) => learnRoute(tripId, route),
    onChange: () => announceSoon(tripId),
    onPause: waitFor,
  });

/** What is still missing of the open trip. The API knows only what is saved, so it waits for that. */
export function askForRoutes() {
  // With the network back, whatever failed without it is asked for anew.
  if (offline.since()) stopAskingForRoutes();
  renderStatus();
  if (offline.since() || saving().state !== 'saved') return;
  const { openCollectionId, openDayId } = state;
  // Also with nothing new to ask for: the day that was opened just now goes first.
  queue?.select(openDayId);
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
  goesOnAtMs = 0;
  renderStatus();
}
