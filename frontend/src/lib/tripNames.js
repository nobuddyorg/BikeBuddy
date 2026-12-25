// @ts-check

import { readDays } from './tripDays.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {import('./tripDays.js').End} End */
/** @typedef {import('./tripDays.js').Stay} Stay */

/** Where a day ends; nothing while its night is open. @param {Trip} trip @param {End} end */
export function endPlace(trip, end) {
  if (end.kind === 'start') return trip.start;
  if (end.kind === 'stay') {
    const { name, address, lat, lon } = /** @type {Stay} */ (
      trip.stays.find(({ id }) => id === end.stayId)
    );
    return { name: name || address, lat, lon };
  }
  return end.kind === 'place'
    ? { name: end.name ?? '', lat: Number(end.lat), lon: Number(end.lon) }
    : undefined;
}

/**
 * What to call each day that counts: by its title, else by where it starts and ends.
 *
 * @param {Trip} trip
 * @returns {Map<string, string>} '' while no place has a name
 */
export const dayNames = (trip) =>
  new Map(
    readDays(trip).map(({ day: { id, title, end }, from }, index, days) => {
      // Where one woke up elsewhere has a name of its own.
      const start = from.name ?? endPlace(trip, days[index - 1].day.end)?.name;
      const names = [start, endPlace(trip, end)?.name].filter(Boolean);
      return [id, title || [...new Set(names)].join(' – ')];
    }),
  );
