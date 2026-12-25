import { send } from './collectionRequests.js';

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
