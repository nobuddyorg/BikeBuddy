// @ts-check

import { roadKm } from './detour.js';
import { readDays } from './tripDays.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {{ distanceKm: number, durationSeconds: number, isEstimate: boolean }} Figures */

/** On country roads, with the villages on the way. */
export const ESTIMATED_KM_PER_HOUR = 55;
const SECONDS_PER_HOUR = 3600;

/** @param {import('./tripDays.js').Position[]} places @returns {Figures} */
function estimate(places) {
  const distanceKm = places
    .slice(1)
    .reduce((sum, place, index) => sum + roadKm(places[index], place), 0);
  const durationSeconds = (distanceKm / ESTIMATED_KM_PER_HOUR) * SECONDS_PER_HOUR;
  return { distanceKm, durationSeconds, isEstimate: true };
}

/**
 * How far and how long each day with a route goes: its route's figures, and an estimate until there
 * is one, to be shown as "about".
 *
 * @param {Trip} trip @param {Map<string, import('./tripRoutes.js').DayRoute>} routes
 * @returns {Map<string, Figures>}
 */
export const dayFigures = (trip, routes) =>
  new Map(
    readDays(trip).flatMap(({ day, from, to }) => {
      const known = routes.get(day.id);
      if (!known) return [];
      if (!known.route) return [[day.id, estimate([from, ...day.stops, to])]];
      const { distanceKm, durationSeconds } = known.route;
      return [[day.id, { distanceKm, durationSeconds, isEstimate: false }]];
    }),
  );

/** @param {Iterable<Figures>} figures @returns {Figures} an estimate as soon as one of them is */
export const sumOfFigures = (figures) =>
  [...figures].reduce(
    (sum, day) => ({
      distanceKm: sum.distanceKm + day.distanceKm,
      durationSeconds: sum.durationSeconds + day.durationSeconds,
      isEstimate: sum.isEstimate || day.isEstimate,
    }),
    { distanceKm: 0, durationSeconds: 0, isEstimate: false },
  );
