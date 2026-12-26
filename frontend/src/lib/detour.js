// @ts-check

import { distanceKm } from './earthDistance.js';

/** @typedef {import('./tripDays.js').Position} Position */

/** A rule of thumb for how much longer country roads are than the straight line. */
const ROAD_SHARE = 1.35;

/** About how far it is on the road. @param {Position} from @param {Position} to */
export const roadKm = (from, to) => distanceKm(from, to) * ROAD_SHARE;

/** Never the -0 that rounding makes of a little less. @param {number} km */
const wholeKm = (km) => Math.round(km) || 0;

/**
 * About how many kilometres longer the days before and after a night get with the night at `place`,
 * a negative number for shorter: an estimate while the rider types, without asking for a route.
 *
 * @param {{ route: { from?: Position, night: Position, to?: Position }, place: Position }} move `from`
 *   is the last place before the night and `to` the first after it; without one that day stays as it is
 * @returns {{ before: number, after: number }}
 */
export function detourKm({ route, place }) {
  const { from, night, to } = route;
  return {
    before: from ? wholeKm(roadKm(from, place) - roadKm(from, night)) : 0,
    after: to ? wholeKm(roadKm(place, to) - roadKm(night, to)) : 0,
  };
}

/**
 * Where a new stop is the least detour: its place among the stops between the first and the last of
 * these places.
 *
 * @param {{ places: Position[], place: Position }} addition at least two places
 */
export function leastDetourIndex({ places, place }) {
  const detours = places.slice(1).map((to, index) => {
    const from = places[index];
    return distanceKm(from, place) + distanceKm(place, to) - distanceKm(from, to);
  });
  return detours.indexOf(Math.min(...detours));
}
