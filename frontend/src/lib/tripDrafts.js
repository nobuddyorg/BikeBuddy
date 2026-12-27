// @ts-check

import { distanceKm } from './earthDistance.js';
import { cutText } from './format.js';
import { placeFrom } from './placeArea.js';
import { MAX_NAME_LENGTH, MAX_TRIP_IDEAS } from './tripLimits.js';
import { withHotels } from './tripHotels.js';
import { newTrip } from './tripOperations.js';

/** @typedef {import('./tripRides.js').Place} Place */
/** @typedef {{ start: Place, days: import('./tripRides.js').Day[], ideas: object[] }} Read as daysFromRides answers it */

/** @param {Read} read @returns {{ name: string, km: number }[]} where the days end that have a name */
const namedEnds = ({ start, days }) =>
  days.flatMap(({ end: { name, lat, lon } }) =>
    name ? [{ name, km: distanceKm(start, { lat, lon }) }] : [],
  );

/**
 * What to call a trip that has no name: after its start and the night farthest from there.
 *
 * @param {Read} read
 * @returns {{ start: string, destination: string } | undefined} nothing while the places have no names
 */
export function tripEnds(read) {
  const [farthest] = namedEnds(read).sort((one, other) => other.km - one.km);
  return read.start.name && farthest
    ? { start: read.start.name, destination: farthest.name }
    : undefined;
}

/**
 * A new trip of days that were read from elsewhere.
 *
 * @param {Read} read @param {{ id: string, name: string, newId: () => string }} trip
 * @returns {{ trip: object } | { refused: 'tooManyIdeas' }}
 */
export function tripOf({ start, days, ideas }, { id, name, newId }) {
  if (ideas.length > MAX_TRIP_IDEAS) return { refused: 'tooManyIdeas' };
  const trip = /** @type {import('./tripDays.js').Trip} */ (
    /** @type {any} */ ({
      ...newTrip({
        id,
        name: cutText(name, MAX_NAME_LENGTH),
        start: placeFrom({ ...start, name: start.name ?? '' }),
        firstDayId: days[0].id,
      }),
      days,
      ideas,
    })
  );
  return { trip: withHotels(trip, newId) };
}
