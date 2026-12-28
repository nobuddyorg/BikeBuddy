// @ts-check

// Which parts of a route are a ferry or cost a toll, and where they are on its line.

import { lineOfRoute, roadKms } from './dayLine.js';

/** @typedef {[number, number]} LatLon */
/** @typedef {[number, number]} RoadPart from and to how many kilometres from the start */
/** @typedef {{ kind: 'ferry' | 'toll', points: LatLon[], middle: import('./tripDays.js').Position }} RoadMark */

// A toll road with a bridge in between is one to the rider.
const SAME_ROAD_KM = 0.5;

/** @param {RoadPart[]} parts in the order of the ride @returns {RoadPart[]} */
const joined = (parts) =>
  parts.reduce((/** @type {RoadPart[]} */ joinedParts, [fromKm, toKm]) => {
    const last = joinedParts[joinedParts.length - 1];
    if (!last || fromKm - last[1] > SAME_ROAD_KM) return [...joinedParts, [fromKm, toKm]];
    return [...joinedParts.slice(0, -1), [last[0], toKm]];
  }, []);

/** A route of the planner knows no places on its way. @param {any} route */
const lineOf = ({ points, distanceKm, ...route }) =>
  route.checkpoints
    ? lineOfRoute({ points, distanceKm, ...route })
    : {
        points,
        marks: [
          { index: 0, km: 0 },
          { index: points.length - 1, km: distanceKm },
        ],
      };

/** @param {{ points: LatLon[], kms: number[] }} line @param {number} km @returns {LatLon} */
function pointAt({ points, kms }, km) {
  const next = kms.findIndex((reached) => reached > km);
  // Rounded, the end of a part can lie beyond that of the line.
  if (next === -1) return points[points.length - 1];
  const [from, to] = [points[next - 1], points[next]];
  const share = (km - kms[next - 1]) / (kms[next] - kms[next - 1]);
  return [from[0] + share * (to[0] - from[0]), from[1] + share * (to[1] - from[1])];
}

/**
 * The ferries of a route, and then its toll roads: where there is no room for all of their signs, a
 * ferry is the one to know of. None on a route from before it was kept where they are.
 *
 * @param {{ ferries?: RoadPart[], tolls?: RoadPart[] } & Record<string, any>} route
 * @returns {RoadMark[]}
 */
export function roadMarks({ ferries = [], tolls = [], ...route }) {
  if (ferries.length + tolls.length === 0) return [];
  const { points, marks } = lineOf(route);
  const line = { points, kms: roadKms({ points, marks }) };
  /** @param {'ferry' | 'toll'} kind @param {RoadPart[]} parts @returns {RoadMark[]} */
  const marksOf = (kind, parts) =>
    joined(parts).map(([fromKm, toKm]) => {
      const between = points.filter(
        (/** @type {LatLon} */ _, /** @type {number} */ index) =>
          line.kms[index] > fromKm && line.kms[index] < toKm,
      );
      const [lat, lon] = pointAt(line, (fromKm + toKm) / 2);
      return {
        kind,
        points: [pointAt(line, fromKm), ...between, pointAt(line, toKm)],
        middle: { lat, lon },
      };
    });
  return [...marksOf('ferry', ferries), ...marksOf('toll', tolls)];
}
