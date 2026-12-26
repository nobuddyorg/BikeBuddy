// @ts-check

import { stayFrom } from './nightMoves.js';
import { setNight } from './tripChanges.js';
import { activeDays, nightRuns } from './tripDays.js';

/** @typedef {import('./tripDays.js').Trip} Trip */

const isAtPlace = (/** @type {import('./tripDays.js').Day} */ { end }) => end.kind === 'place';
const lastDayOf = (/** @type {Trip} */ trip) => activeDays(trip).slice(-1);

/**
 * Each night at a mere place as a hotel that is not booked yet: only a hotel has a booking, rest days
 * and an entry in the calendar. Where the trip ends, nobody needs one.
 *
 * @template {Trip} T
 * @param {T} trip @param {() => string} newId
 * @returns {T}
 */
export function withHotels(trip, newId) {
  const nights = nightRuns(trip)
    .filter(([first]) => isAtPlace(first) && !lastDayOf(trip).includes(first))
    .map((days) => ({ days, stay: stayFrom(/** @type {any} */ (days[0].end), newId()) }));
  return {
    ...trip,
    stays: [...trip.stays, ...nights.map(({ stay }) => stay)],
    days: trip.days.map((day) => {
      const night = nights.find(({ days }) => days.includes(day));
      return night ? { ...day, end: { kind: 'stay', stayId: night.stay.id } } : day;
    }),
  };
}

/** Where the trip ended at a mere place, a day that follows makes a night of it. @param {Trip} trip @param {string} newStayId */
export const hotelAtTheEnd = (trip, newStayId) =>
  lastDayOf(trip)
    .filter(isAtPlace)
    .map(({ id, end }) =>
      setNight(trip, {
        dayId: id,
        stay: stayFrom(/** @type {any} */ (end), newStayId),
        scope: 'run',
      }),
    );
