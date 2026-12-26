import { send } from './collectionRequests.js';

const TOO_MANY_REQUESTS = 429;
// The API calculates one route at a time for each rider, and a day of the trip may be under way.
const ROADS_TRIES = 3;
const NEXT_TRY_MS = 3000;

// A day asks the routing server up to six times, each answered within ten seconds or not at all.
const ROUTE_LIMIT_MS = 60_000;

/**
 * The route of a day of the trip as it is stored, or a line of the rider's own to be stored with it.
 * What the API has already is answered at once.
 *
 * @param {string} tripId
 * @param {{ dayId: string } | { lineId: string, points: [number, number][], heights: number[] }} wanted
 * @returns {Promise<import('../lib/routeQueue.js').Outcome>} the route with its points
 */
export const requestDayRoute = (tripId, wanted) =>
  send(`/api/v1/collections/${tripId}/routes`, {
    method: 'POST',
    body: wanted,
    signal: AbortSignal.timeout(ROUTE_LIMIT_MS),
  });

/**
 * Other roads between two places, the present one perhaps among them.
 *
 * @param {{ from: import('../lib/tripDays.js').Position, to: import('../lib/tripDays.js').Position,
 *   motorways: boolean }} wanted
 * @returns {Promise<{ answer?: { alternatives: import('../lib/otherRoads.js').Road[] }, problem?: string }>}
 */
export async function requestRoads(wanted) {
  for (let tried = 1; ; tried += 1) {
    const outcome = await send('/api/v1/routes/alternatives', {
      method: 'POST',
      body: wanted,
      signal: AbortSignal.timeout(ROUTE_LIMIT_MS),
    });
    if (outcome.status !== TOO_MANY_REQUESTS || tried === ROADS_TRIES) return outcome;
    await new Promise((resolve) => setTimeout(resolve, NEXT_TRY_MS));
  }
}

/**
 * Whether a road of a day of the trip is closed when the rider is there, by the trip as it is stored.
 *
 * @param {string} tripId @param {{ dayId: string }} day
 * @returns {Promise<{ answer?: import('../lib/closedRoads.js').Closure, status?: number, problem?: string }>}
 */
export const requestClosures = (tripId, { dayId }) =>
  send(`/api/v1/collections/${tripId}/closures`, {
    method: 'POST',
    body: { dayId },
    signal: AbortSignal.timeout(ROUTE_LIMIT_MS),
  });
