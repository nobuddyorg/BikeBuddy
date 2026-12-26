// @ts-check

import { ridden } from './ridden.js';
import { activeDays, readDays } from './tripDays.js';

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

/**
 * How far a trip has been ridden: its days with a ride among those to ride, without the days of rest.
 *
 * @param {{ trip: Trip, tours: { id: string }[] }} known
 */
export function tripProgress({ trip, tours }) {
  const isKnown = (/** @type {string} */ tourId) => tours.some(({ id }) => id === tourId);
  const days = readDays(trip).filter(({ kind }) => kind !== 'rest');
  return ridden(days.map(({ day }) => ({ isRidden: Boolean(day.tourIds?.some(isKnown)) })));
}
