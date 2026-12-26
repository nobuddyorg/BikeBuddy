// @ts-check

import { distanceKm } from './earthDistance.js';
import { reachOf } from './forecastReach.js';
import { positionsOn } from './wayInTime.js';

/** @typedef {import('./tripDays.js').Position} Position */
/** @typedef {ReturnType<typeof import('./tripDays.js').readDays>[number]} Reading */
/** @typedef {Map<string, import('./tripRoutes.js').DayRoute>} Routes */

/** Two places this near have the same weather. */
const SAME_KM = 2;
/** With the steps along the line this leaves nobody further from a place than `hoursAt` looks for one. */
const APART_KM = 20;
const LINE_STEP_KM = 10;

/** The kilometre of the highest point, nothing where no height is known. @param {any} route @returns {number | undefined} */
export function highestKm({ profile }) {
  const heights = profile.map((/** @type {[number, number]} */ [, metres]) => metres);
  return profile[heights.indexOf(Math.max(...heights))]?.[0];
}

/** In steps of ten kilometres at most, from the start to the end. @param {any} route */
function lineOf(route) {
  const positionAt = positionsOn(route);
  const count = Math.ceil(route.distanceKm / LINE_STEP_KM);
  return Array.from({ length: count + 1 }, (_, index) =>
    positionAt((index / count) * route.distanceKm),
  );
}

/** @param {any} route */
function highestOf(route) {
  const km = highestKm(route);
  return km === undefined ? [] : [positionsOn(route)(km)];
}

/**
 * Where to ask for the weather of a trip: at the highest point of each day, its ends and stops, and
 * along the way, for the days somebody has a forecast for.
 *
 * @param {{ readings: Map<string, Reading>, routes: Routes, dates: Map<string, string>, today: string }} trip
 *   as `readTrip` answers it, and the rider's 'YYYY-MM-DD'
 * @returns {Position[]} the same however much is known of a route, and no two for the same weather
 */
export function weatherPlaces({ readings, routes, dates, today }) {
  const days = [...readings.values()].filter(({ day, kind }) => {
    const date = dates.get(day.id);
    return date && kind !== 'open' && ['near', 'trend'].includes(reachOf({ date, today }));
  });
  const ways = days.flatMap(({ day }) => routes.get(day.id)?.route ?? []);
  const named = days.flatMap(({ day, from, to }) => [
    ...[from, to].filter(({ unknown }) => !unknown),
    ...day.stops.filter(({ through }) => !through),
  ]);
  /** @type {Position[]} */
  const places = [];
  /** @param {Position[]} candidates @param {number} apartKm */
  const add = (candidates, apartKm) => {
    for (const { lat, lon } of candidates) {
      const place = { lat, lon };
      if (places.every((other) => distanceKm(other, place) > apartKm)) places.push(place);
    }
  };
  add(ways.flatMap(highestOf), SAME_KM);
  add(named, SAME_KM);
  add(ways.flatMap(lineOf), APART_KM);
  return places;
}
