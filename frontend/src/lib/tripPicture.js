// @ts-check

import { lineOfRoute } from './dayLine.js';
import { activeDays, dayColours, dayNumbers, routedDays } from './tripDays.js';
import { dayNames } from './tripNames.js';
import { tripsByTime } from './tripSummaries.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/**
 * @typedef {{ start: [number, number], dayCount: number, startDate?: string }} Planned `startDate` only
 *   once the trip is over: before that, the picture would say when nobody is at home
 */

/**
 * What a picture to share shows of a trip: its days as rides, those with a route.
 *
 * @param {Trip} trip
 * @param {{ routes: Map<string, import('./tripRoutes.js').Route>, today: string, dayLabel: (number: string | number) => string }} known
 */
export function tripPicture(trip, { routes, today, dayLabel }) {
  const [numbers, names, colours] = [dayNumbers(trip), dayNames(trip), dayColours(trip)];
  const { name, startDate, start } = trip;
  const dayCount = activeDays(trip).length;
  const { over } = tripsByTime([{ id: '', name, startDate, dayCount, updatedAt: '' }], { today });
  return {
    title: name,
    planned: /** @type {Planned} */ ({
      start: [start.lat, start.lon],
      dayCount,
      ...(over.length > 0 && { startDate }),
    }),
    rides: routedDays(trip).flatMap((day) => {
      const route = routes.get(day.id);
      if (!route) return [];
      const number = /** @type {string | number} */ (numbers.get(day.id));
      const tour = {
        id: day.id,
        name: names.get(day.id) || dayLabel(number),
        distance: route.distanceKm,
        elevationGain: route.climbMetres,
        movingSeconds: route.durationSeconds,
        heatmapData: lineOfRoute(/** @type {any} */ (route)).points,
      };
      return [{ tour, number, .../** @type {object} */ (colours.get(day.id)) }];
    }),
  };
}
