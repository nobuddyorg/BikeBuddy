// @ts-check

import { pointAtKm } from './daySchedule.js';

/** @typedef {{ distanceKm: number, points: [number, number][], checkpoints: import('./daySchedule.js').Checkpoint[] }} Route */
/** @typedef {{ before: Route, after: Route }} Beside the routes of the days before and after a night */

const DECIMALS = 5;
const rounded = (/** @type {number} */ degrees) => Number(degrees.toFixed(DECIMALS));

/**
 * The whole kilometres from the start of the day before between which its night can be pushed: no
 * farther than the nearest stop on either side, or a day would lead back.
 *
 * @param {Beside} beside
 * @returns {{ least: number, now: number, most: number }} `most` is below `least` if there is no room
 */
export function pushRange({ before, after }) {
  const lastStopKm = before.checkpoints[before.checkpoints.length - 2].km;
  const nextStopKm = before.distanceKm + after.checkpoints[1].km;
  return {
    least: Math.floor(lastStopKm) + 1,
    now: Math.round(before.distanceKm),
    most: Math.ceil(nextStopKm) - 1,
  };
}

/** The night so many kilometres from the start of the day before. @param {Beside} beside @param {number} km */
export function pushedTo({ before, after }, km) {
  const { distanceKm } = before;
  const [lat, lon] = km < distanceKm ? pointAtKm(before, km) : pointAtKm(after, km - distanceKm);
  return {
    place: { lat: rounded(lat), lon: rounded(lon) },
    beforeKm: km,
    afterKm: distanceKm + after.distanceKm - km,
  };
}
