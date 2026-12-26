// All routes of the open trip at once, for what is taken out of it.
import { askInTurn } from '../lib/askInTurn.js';
import { isPassing } from '../lib/routeQueue.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import { toast } from './toast.js';
import { pause } from './dialogTalk.js';
import { requestDayRoute } from './tripRequests.js';
import { learnRoute, routes, saveNow } from './tripStore.js';

const ROUTE_REST_MS = 10_000;
// Taken away once all is there; a rider who left would not want it for good.
const NOTICE_MS = 120_000;

/** With the points of its line, not only the outline. */
export const hasPoints = (route) => route?.points !== undefined;
export const isKnown = (route) => route !== undefined;

/** The routes of these days that are there, by day. */
function routesNow(isEnough) {
  return new Map(
    [...routes()].flatMap(([dayId, { route }]) => (isEnough(route) ? [[dayId, route]] : [])),
  );
}

/**
 * Asks for the routes that are not there yet, one after the other. A day without a road is left out,
 * and a server that does not answer ends it.
 *
 * @param {string[]} dayIds
 * @param {{ isEnough: (route?: object) => boolean, onProgress: (done: number, total: number) => void,
 *   isWanted: () => boolean }} options
 * @returns {Promise<{ found: Map<string, object>, problem: string }>} `found` by day, as far as it went
 */
export async function loadRoutes(dayIds, { isEnough, onProgress, isWanted }) {
  const tripId = state.openCollectionId;
  const isHere = () => isWanted() && state.openCollectionId === tripId;
  const missing = dayIds.filter((dayId) => !routesNow(isEnough).has(dayId));
  // The API knows only what is saved.
  if (missing.length > 0) await saveNow(tripId);
  for (const [index, dayId] of missing.entries()) {
    if (!isHere()) break;
    onProgress(dayIds.length - missing.length + index, dayIds.length);
    const { problem, status } = await askInTurn([dayId], {
      ask: () => requestDayRoute(tripId, { dayId }),
      learn: (_dayId, route) => learnRoute(tripId, route),
      pause,
      restMs: ROUTE_REST_MS,
      isWanted: isHere,
    });
    if (problem && isPassing(status)) return { found: routesNow(isEnough), problem };
  }
  return { found: isHere() ? routesNow(isEnough) : new Map(), problem: '' };
}

/**
 * The same with a notice while something is missing, for what has no dialog to say it in.
 *
 * @param {string[]} dayIds
 * @param {{ isEnough: (route?: object) => boolean, isWanted: () => boolean }} options
 */
export async function loadRoutesWithNotice(dayIds, options) {
  let hideNotice;
  const onProgress = () => {
    hideNotice ??= toast(i18n.t('trip.calculating'), { durationMs: NOTICE_MS });
  };
  const loaded = await loadRoutes(dayIds, { ...options, onProgress });
  hideNotice?.();
  return loaded;
}
