// @ts-check

import { bestLineOf } from './dayPlaces.js';
import { pointAtKm } from './daySchedule.js';
import { readDays } from './tripDays.js';

/** @typedef {import('./tripDays.js').Position} Position */
/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {Map<string, import('./tripRoutes.js').DayRoute>} Routes */
/**
 * @typedef {{ dayId: string, km: number, place: Position, askKm: number, countsFerry: boolean }} FuelEnd
 *   how far into the day the range ends, without the reserve, and a little before that, where to look for
 *   a station; `countsFerry` where a day since the last full tank takes a ferry
 */

/** What is left of the range without the reserve of 15 %. */
const PLANNED_SHARE = 0.85;
const ASK_BEFORE_KM = 8;
const UNKNOWN = Infinity;

/**
 * One day of riding: what is left of the tank at its end, and where it was empty.
 *
 * @param {{ fillKms: number[], distanceKm: number }} ride @param {{ left: number, full: number }} tank in kilometres
 */
function rideOn({ fillKms, distanceKm }, { left, full }) {
  let [from, remaining] = [0, left];
  /** @type {number[]} */
  const emptyKms = [];
  /** @param {number} toKm */
  function rideTo(toKm) {
    const isEmpty = remaining < toKm - from;
    if (isEmpty) emptyKms.push(from + remaining);
    // Nobody knows where the rider fills up then.
    remaining = isEmpty ? UNKNOWN : remaining - (toKm - from);
    from = toKm;
  }
  for (const km of fillKms) {
    rideTo(km);
    remaining = full;
  }
  rideTo(distanceKm);
  return { left: remaining, emptyKms };
}

/** The days of riding with a known route, each with how the tank fares. @param {Trip} trip @param {Routes} routes */
function tankByDay(trip, routes) {
  const { fuelRangeKm } = trip.defaults;
  if (fuelRangeKm === undefined) return [];
  const full = fuelRangeKm * PLANNED_SHARE;
  let left = full;
  let countsFerry = false;
  return readDays(trip).flatMap(({ day, kind }) => {
    if (kind === 'rest') return [];
    const route = routes.get(day.id)?.route;
    if (!route) {
      left = UNKNOWN;
      return [];
    }
    const isCounted = left !== UNKNOWN;
    const fillKms = day.stops.flatMap(({ filledUp }, index) =>
      filledUp ? [route.checkpoints[index + 1].km] : [],
    );
    const ride = rideOn({ fillKms, distanceKm: route.distanceKm }, { left, full });
    left = ride.left;
    const hasFerry = Boolean(route.hasFerry);
    const sinceFull = countsFerry || hasFerry;
    countsFerry = fillKms.length > 0 ? hasFerry : sinceFull;
    return [{ dayId: day.id, route, isCounted, emptyKms: ride.emptyKms, countsFerry: sinceFull }];
  });
}

/**
 * Where the range of the tank ends on each day, counted from the last stop that is "filled up", and
 * from the start of the trip. Only the first on a day; after one, or a day whose route is not known, the
 * count goes on only from the next stop with a full tank.
 *
 * `defaults.fuelRangeKm` of the trip is the full tank; without it the answer is empty.
 *
 * @param {Trip} trip @param {Routes} routes
 * @returns {Map<string, FuelEnd>} by the id of the day
 */
export const fuelEnds = (trip, routes) =>
  new Map(
    tankByDay(trip, routes).flatMap(({ dayId, route, emptyKms, countsFerry }) =>
      emptyKms.slice(0, 1).map((km) => {
        const [lat, lon] = pointAtKm(bestLineOf(route), km);
        const askKm = Math.max(0, km - ASK_BEFORE_KM);
        return [dayId, { dayId, km, place: { lat, lon }, askKm, countsFerry }];
      }),
    ),
  );

/** The days the tank certainly lasts for. @param {Trip} trip @param {Routes} routes @returns {Set<string>} */
export const lastingDays = (trip, routes) =>
  new Set(
    tankByDay(trip, routes).flatMap(({ dayId, isCounted, emptyKms }) =>
      isCounted && emptyKms.length === 0 ? [dayId] : [],
    ),
  );
