import { askForRoute, askInTime } from './mapServices.js';

const TOO_MANY_REQUESTS = 429;
// The API calculates one route at a time for each rider, and a day of the trip may be under way.
const ROADS_TRIES = 3;
const NEXT_TRY_MS = 3000;

const routesPath = (tripId) => `/api/v1/collections/${tripId}/routes`;

/**
 * The route of a day of the trip as it is stored, or a line of the rider's own to be stored with it.
 * What the API has already is answered at once, so it waits for no calculation.
 *
 * @param {string} tripId
 * @param {{ dayId: string } | { lineId: string, points: [number, number][], heights: number[] }} wanted
 * @returns {Promise<import('../lib/routeQueue.js').Outcome>} the route with its points
 */
export const requestDayRoute = (tripId, wanted) => askInTime(routesPath(tripId), wanted);

/**
 * The same for a day whose route is still to be calculated.
 *
 * @param {string} tripId @param {{ dayId: string }} wanted
 * @returns {Promise<import('../lib/routeQueue.js').Outcome>}
 */
export const calculateDayRoute = (tripId, wanted) => askForRoute(routesPath(tripId), wanted);

/**
 * Other roads between two places, the present one perhaps among them.
 *
 * @param {{ from: import('../lib/tripDays.js').Position, to: import('../lib/tripDays.js').Position,
 *   motorways: boolean, avoidTolls: boolean, avoidFerries: boolean }} wanted
 * @returns {Promise<{ answer?: { alternatives: import('../lib/otherRoads.js').Road[] }, problem?: string }>}
 */
export async function requestRoads(wanted) {
  for (let tried = 1; ; tried += 1) {
    const outcome = await askForRoute('/api/v1/routes/alternatives', wanted);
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
  askForRoute(`/api/v1/collections/${tripId}/closures`, { dayId });
