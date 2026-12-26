// @ts-check

import { lineColour } from './lineColours.js';
import { dayOfRide } from './searchDates.js';

/** @typedef {import('./lookBack.js').Ride} Ride */

/** @param {Ride} one @param {Ride} other */
const oldestFirst = (one, other) => one.createdAt.localeCompare(other.createdAt);

/** Without what only a ride that was opened has: it would say of the year what is true of a few. @param {Ride} ride */
const asListed = (ride) => ({ ...ride, maxElevation: undefined, movingSeconds: undefined });

/**
 * The rides of one year in the shape of an open collection, for `lookBackOfCollection`.
 *
 * @param {{ tours: Ride[], year: number }} asked
 */
export function yearView({ tours, year }) {
  const rides = tours
    .filter(({ createdAt }) => dayOfRide(createdAt).some((day) => day.year === year))
    .toSorted(oldestFirst);
  return {
    collection: { id: String(year), name: String(year), description: '', texts: [] },
    items: rides.map((tour, index) => ({
      id: tour.id,
      name: tour.name,
      number: index + 1,
      ...lineColour(index),
      tour: asListed(tour),
    })),
    highlights: { chosen: [], suggested: [] },
  };
}
