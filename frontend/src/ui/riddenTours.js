// The rider's tours as the rules for the days of a trip read them. Their lines come with the map's data,
// which a phone has not asked for before.
import { routePointSets } from '../lib/routes.js';
import { rideDate } from '../lib/tourMatching.js';
import { offline } from './offlineState.js';
import { loadMapData } from './routes.js';
import { state } from './state.js';

/** Those in no trip; one in another trip belongs there. */
export function freeTours() {
  const taken = new Set(state.trips.flatMap(({ tourIds }) => tourIds));
  return state.tours.filter(({ id }) => !taken.has(id));
}

/** @returns {import('../lib/tourMatching.js').RiddenTour} */
export function riddenTour(tour) {
  const { id, createdAt } = tour;
  const parts = routePointSets([tour]);
  const [start] = parts.flat();
  if (!start) return { id, date: '', parts };
  const offsetMinutes = -new Date(createdAt).getTimezoneOffset();
  return { id, parts, date: rideDate({ createdAt, longitude: start[1], offsetMinutes }) };
}

const lacksLine = ({ heatmapData }) => heatmapData === undefined;

let asking;

/**
 * Asks for the lines of these tours where one is missing, once for all who want them. After a failure a
 * tour counts as one without a line, so that nothing asks again and again.
 *
 * @returns {Promise<boolean>} whether there is something new to draw
 */
export async function askForLines(tours) {
  if (offline.since() || !tours.some(lacksLine)) return false;
  asking ??= loadMapData().finally(() => {
    asking = undefined;
  });
  await asking;
  return true;
}
