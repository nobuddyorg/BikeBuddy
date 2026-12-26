// @ts-check

import { MAX_COLLECTION_ITEMS, itemIdsOf } from './collectionItems.js';
import { dayOfRide } from './searchDates.js';
import { fold } from './searchText.js';

// A collection that is filled by a rule. Its rides are held like any others, so nothing but these few
// functions and the operations `setRule` and `follow` (collections.js) knows of rules.

/** @typedef {{ south: number, west: number, north: number, east: number }} Region */
/**
 * @typedef {{
 *   year?: number, months?: number[], region?: Region, minKm?: number, maxKm?: number, name?: string,
 *   leftOut?: string[],
 * }} Rule a ride fits what all of it says; `months` from 1; `leftOut`: rides taken out by hand
 */
/** @typedef {{ id: string, name: string, createdAt: string, distance?: number | null, heatmapData?: [number, number][] }} Ride with its line only once that is loaded */
/** @typedef {import('./collections.js').Collection} Collection */

const LAT_LIMIT = 90;
const LON_LIMIT = 180;

/** Whether it says anything of the rides. */
export const hasConditions = (/** @type {Rule} */ rule = {}) =>
  Object.keys(rule).some((field) => field !== 'leftOut');

/** Its lines have to be there before a rule with a region says anything (`askForLines`). @param {Rule} [rule] */
export const needsLines = (rule) => rule?.region !== undefined;

/** @param {Region} region */
const isInside =
  ({ south, west, north, east }) =>
  (/** @type {[number, number]} */ [lat, lon]) =>
    lat >= south && lat <= north && lon >= west && lon <= east;

/** @param {number} value @param {number} limit */
const within = (value, limit) => Math.min(limit, Math.max(-limit, value));

/** The present view of a map, as the API takes it; one zoomed far out shows the world more than once. @param {Region} view @returns {Region} */
export const regionOf = ({ south, west, north, east }) => ({
  south: within(south, LAT_LIMIT),
  west: within(west, LON_LIMIT),
  north: within(north, LAT_LIMIT),
  east: within(east, LON_LIMIT),
});

/** @param {Rule} rule @returns {(ride: Ride) => boolean} */
function fitsRule({ year, months, region, minKm = 0, maxKm = Infinity, name = '' }) {
  const words = fold(name).short.trim();
  return ({ createdAt, distance, heatmapData, name: rideName }) => {
    const km = distance ?? 0;
    const fitsDate = dayOfRide(createdAt).some(
      (day) => (year ?? day.year) === day.year && (months ?? [day.month]).includes(day.month),
    );
    return (
      fitsDate &&
      km >= minKm &&
      km <= maxKm &&
      fold(rideName).short.includes(words) &&
      (region === undefined || (heatmapData?.some(isInside(region)) ?? false))
    );
  };
}

/** @param {Ride} one @param {Ride} other */
const newestFirst = (one, other) => other.createdAt.localeCompare(one.createdAt);

/**
 * The rides that belong in by the rule, the newest first; none taken out by hand.
 *
 * @param {{ rule: Rule, tours: Ride[] }} known @returns {string[]} without a condition none
 */
export function ridesByRule({ rule, tours }) {
  if (!hasConditions(rule)) return [];
  return tours
    .filter(fitsRule(rule))
    .filter(({ id }) => !rule.leftOut?.includes(id))
    .toSorted(newestFirst)
    .map(({ id }) => id);
}

/** Those of the rides that a collection does not hold yet, as many as it has room for. @param {{ collection: Collection, tourIds: string[] }} change */
export function withRoom({ collection, tourIds }) {
  const held = itemIdsOf(collection);
  return tourIds
    .filter((id) => !held.includes(id))
    .slice(0, Math.max(0, MAX_COLLECTION_ITEMS - held.length));
}

/**
 * The operation that gives a collection this rule: what came in by the rule before and does not fit any
 * more goes, unless something was written about it or one of its photos chosen.
 *
 * @param {{ collection: Collection, rule: Rule, tours: Ride[] }} change `{}` as the rule ends it, and all stay
 * @returns {import('./collections.js').Operation}
 */
export function ruleChange({ collection, rule, tours }) {
  const { leftOut } = collection.rule ?? {};
  if (!hasConditions(rule)) return { kind: 'setRule', rule: {}, tourIds: [], goneIds: [] };
  const next = { ...rule, ...(leftOut && { leftOut }) };
  const tourIds = ridesByRule({ rule: next, tours });
  const treasured = [...collection.texts, ...collection.highlights, collection.cover].map(
    (kept) => kept?.tourId,
  );
  const goneIds = ridesByRule({ rule: collection.rule ?? {}, tours }).filter(
    (id) => collection.tourIds.includes(id) && !tourIds.includes(id) && !treasured.includes(id),
  );
  return { kind: 'setRule', rule: next, tourIds, goneIds };
}

/**
 * The rides that fit the rule of a collection and are not in it yet: for the operation `follow`.
 *
 * @param {{ collection: Collection, tours: Ride[] }} known
 */
export const ridesToAdd = ({ collection, tours }) =>
  withRoom({ collection, tourIds: ridesByRule({ rule: collection.rule ?? {}, tours }) });
