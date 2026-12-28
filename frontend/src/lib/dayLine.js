// @ts-check

import { kilometresAlong } from './earthDistance.js';
import { distanceToSegment, shareAlongSegment } from './routeSection.js';

/** @typedef {[number, number]} LatLon */
/** @typedef {import('./tripDays.js').Position} Position */
/** @typedef {import('./tripRoutes.js').Route} Route */
/** @typedef {{ index: number, km: number }} Mark */
/**
 * @typedef {{ points: LatLon[], marks: Mark[], stopKms: number[] }} DayLine what is drawn of a day:
 *   `marks` are points whose kilometre is known, the first and the last among them, and `stopKms`
 *   where its stops are
 */
/** @typedef {Position & { km: number, leg: number }} LinePlace `leg` counts the stops before it */

/** Its points once the day was opened, before that its outline. @param {Route} route @returns {DayLine} */
export function lineOfRoute({ points, outline, checkpoints, distanceKm }) {
  const stopKms = checkpoints.slice(1, -1).map((/** @type {{ km: number }} */ { km }) => km);
  if (points) {
    const marks = checkpoints.map((/** @type {any} */ { pointIndex, km }) => ({
      index: pointIndex,
      km,
    }));
    return { points, marks, stopKms };
  }
  const ends = [
    { index: 0, km: 0 },
    { index: outline.length - 1, km: distanceKm },
  ];
  return { points: outline, marks: ends, stopKms };
}

/** From place to place, as long as there is no route. @param {Position[]} places @returns {DayLine} */
export function straightLine(places) {
  const points = places.map(({ lat, lon }) => /** @type {LatLon} */ ([lat, lon]));
  const kms = kilometresAlong(points);
  return { points, marks: kms.map((km, index) => ({ index, km })), stopKms: kms.slice(1, -1) };
}

/** On a flat map true to shape around this latitude. @param {number} aroundLat */
const flattening = (aroundLat) => {
  const width = Math.cos((aroundLat * Math.PI) / 180);
  return (/** @type {LatLon} */ [lat, lon]) => ({ x: lon * width, y: lat });
};

/** The segment of the line that passes the place nearest. @param {{ x: number, y: number }[]} flat @param {{ x: number, y: number }} tap */
function nearestSegment(flat, tap) {
  const distances = flat.slice(1).map((to, index) => distanceToSegment(tap, flat[index], to));
  return distances.reduce(
    (best, distance, index) => (distance < distances[best] ? index : best),
    0,
  );
}

/** The simplified line is a little shorter than the road the kilometres are of. @param {Mark[]} marks @param {{ along: number[], reached: number }} line */
function roadKmAt(marks, { along, reached }) {
  const next = 1 + marks.slice(1, -1).filter(({ index }) => along[index] < reached).length;
  const [from, to] = [marks[next - 1], marks[next]];
  const length = along[to.index] - along[from.index];
  const share = length && (reached - along[from.index]) / length;
  return from.km + share * (to.km - from.km);
}

/** How far along the road each point of the line is. @param {Pick<DayLine, 'points' | 'marks'>} line */
export function roadKms({ points, marks }) {
  const along = kilometresAlong(points);
  return along.map((reached) => roadKmAt(marks, { along, reached }));
}

/**
 * The place on the line of a day that was meant with a tap beside it.
 *
 * @param {DayLine} line @param {Position} tap @returns {LinePlace}
 */
export function placeOnLine({ points, marks, stopKms }, tap) {
  const flatten = flattening(tap.lat);
  const flat = points.map(flatten);
  const target = flatten([tap.lat, tap.lon]);
  const index = nearestSegment(flat, target);
  const share = shareAlongSegment(target, flat[index], flat[index + 1]);
  const [from, to] = [points[index], points[index + 1]];
  const along = kilometresAlong(points);
  const reached = along[index] + share * (along[index + 1] - along[index]);
  const km = roadKmAt(marks, { along, reached });
  return {
    lat: from[0] + share * (to[0] - from[0]),
    lon: from[1] + share * (to[1] - from[1]),
    km,
    leg: stopKms.filter((stopKm) => stopKm <= km).length,
  };
}

/** The part of a route between two neighbouring places, once its points are there. @param {{ points: LatLon[], checkpoints: { pointIndex: number, km: number, seconds: number }[] }} route @param {number} leg */
export function legOf({ points, checkpoints }, leg) {
  const [from, to] = [checkpoints[leg], checkpoints[leg + 1]];
  return {
    points: points.slice(from.pointIndex, to.pointIndex + 1),
    distanceKm: to.km - from.km,
    durationSeconds: to.seconds - from.seconds,
  };
}
