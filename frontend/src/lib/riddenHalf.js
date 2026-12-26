// @ts-check

import { activeDays } from './tripDays.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {{ dayId: string, tourIds: string[], plannedKm: number, riddenKm: number }} RiddenDay `plannedKm` is 0 where there is no route */

/**
 * The days that have been ridden, with what was planned. A ride that is deleted by now counts no more.
 *
 * @type {(known: {
 *   trip: Trip, routes: Map<string, import('./tripRoutes.js').DayRoute>, tours: { id: string, distance?: number }[],
 * }) => RiddenDay[]}
 */
export function riddenHalf({ trip, routes, tours }) {
  const kmById = new Map(tours.map(({ id, distance = 0 }) => [id, distance]));
  return activeDays(trip).flatMap(({ id: dayId, tourIds }) => {
    const ridden = tourIds?.filter((tourId) => kmById.has(tourId));
    if (!ridden?.length) return [];
    return [
      {
        dayId,
        tourIds: ridden,
        plannedKm: routes.get(dayId)?.route?.distanceKm ?? 0,
        riddenKm: ridden.reduce((sum, tourId) => sum + Number(kmById.get(tourId)), 0),
      },
    ];
  });
}
