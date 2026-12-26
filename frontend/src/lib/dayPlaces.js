// @ts-check

import { splitPoint } from './dayLoad.js';
import { pointAtKm } from './daySchedule.js';
import { distanceKm } from './earthDistance.js';
import { shapeIndexes } from './lineShape.js';
import { MAX_DAY_STOPS } from './tripLimits.js';

/** @typedef {import('./tripDays.js').Day} Day */
/** @typedef {import('./tripDays.js').Position} Position */
/** @typedef {{ from: any, stops: Position[], to: any }} Way its ends as readDays answers them */

const SECONDS_PER_MINUTE = 60;

/**
 * The outline of a route as a line of its own: a little less exact than its points, but always there.
 *
 * @param {any} route @returns {{ points: [number, number][], checkpoints: import('./daySchedule.js').Checkpoint[] }}
 */
export const outlineOf = ({ outline, distanceKm: km, durationSeconds: seconds }) => ({
  points: outline,
  checkpoints: [
    { pointIndex: 0, km: 0, seconds: 0 },
    { pointIndex: outline.length - 1, km, seconds },
  ],
});

/** Its points once the day was opened, before that its outline. @param {any} route */
export const bestLineOf = (route) => (route.points ? route : outlineOf(route));

/**
 * The place a day is half ridden at, as a night of splitDay: near enough on the outline while the
 * points of the line are not there.
 *
 * @param {any} route
 * @param {Day} day
 * @returns {{ km: number, beforeId: string, lat: number, lon: number }} `beforeId` is the stop after it
 */
export function halfwayOf(route, day) {
  const { checkpoints, durationSeconds } = route;
  const halfway = splitPoint(route, { ridingMinutes: durationSeconds / 2 / SECONDS_PER_MINUTE });
  const [lat, lon] = pointAtKm(bestLineOf(route), halfway);
  const next = day.stops.findIndex((_, index) => checkpoints[index + 1].km > halfway);
  return { km: halfway, beforeId: day.stops[next]?.id ?? '', lat, lon };
}

/** @param {any} one @param {any} other @returns {number} 0 from or to a place nobody knows yet */
const between = (one, other) => (one.unknown || other.unknown ? 0 : distanceKm(one, other));

/** Where a new stop is least out of the way: its place among the stops. @param {Way} way @param {Position} place */
export function stopIndexFor({ from, stops, to }, place) {
  const places = [from, ...stops, to];
  const detours = places
    .slice(1)
    .map(
      (next, index) =>
        between(places[index], place) + between(place, next) - between(places[index], next),
    );
  return detours.lastIndexOf(Math.min(...detours));
}

/**
 * The places that keep the shape of an exact line, as stops the rider only passes: what makes it
 * movable.
 *
 * @param {[number, number][]} points @param {() => string} newId
 */
export const stopsAlong = (points, newId) =>
  shapeIndexes(points, MAX_DAY_STOPS + 2)
    .slice(1, -1)
    .map((index) => ({
      id: newId(),
      name: '',
      lat: points[index][0],
      lon: points[index][1],
      through: /** @type {const} */ (true),
    }));
