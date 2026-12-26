// @ts-check

import { distanceKm } from './earthDistance.js';

/** @typedef {{ name: string, lat: number, lon: number }} Place */
/** @typedef {{ place: Place, km: number, before?: Link }} Link the shortest way that ends at a place */

// Two places of one name this far apart are not the same place looked up twice.
const FAR_APART_KM = 30;

/** @param {Link[]} links @returns {Link} the first of equals: the search lists the better one first */
const shortest = (links) => links.reduce((best, link) => (link.km < best.km ? link : best));

/** @param {Link[]} before @returns {(place: Place) => Link} */
const linkedTo = (before) => (place) =>
  shortest(
    before.map((link) => ({
      place,
      km: link.km + distanceKm(link.place, place),
      before: link,
    })),
  );

/** @param {Link} [link] @returns {Place[]} */
const wayTo = (link) => (link ? [...wayTo(link.before), link.place] : []);

/** Of those near to each other only the best match: the search knows it better than the way does. */
const differentPlaces = (/** @type {Place[]} */ places) =>
  places.reduce(
    (kept, place) =>
      kept.some((other) => distanceKm(other, place) <= FAR_APART_KM) ? kept : [...kept, place],
    /** @type {Place[]} */ ([]),
  );

/**
 * Which place is meant by each name of a route, when a search answers several: those that make the
 * whole way shortest, as the first answer can lie at the other end of a country.
 *
 * @param {Place[][]} candidates for each name in the order of the ride, best match first
 * @returns {{ place?: Place, mustCheck: boolean }[]} for each name; `mustCheck` where nothing was
 *   found, or where places far from each other share the name
 */
export function placeChain(candidates) {
  /** @type {Link[]} */
  let ends = [];
  const different = candidates.map(differentPlaces);
  for (const places of different.filter(({ length }) => length > 0)) {
    ends = places.map(ends.length > 0 ? linkedTo(ends) : (place) => ({ place, km: 0 }));
  }
  const chosen = wayTo(ends.length > 0 ? shortest(ends) : undefined);
  return different.map(({ length }) =>
    length === 0 ? { mustCheck: true } : { place: chosen.shift(), mustCheck: length > 1 },
  );
}
