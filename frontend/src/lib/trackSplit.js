// @ts-check

import { kilometresAlong } from './earthDistance.js';

/** @typedef {import('./gpxText.js').Track} Track */

const MS_PER_HOUR = 3_600_000;
// Slower is a stop; the API leaves it out of the riding time too (parseGpx.js).
const STANDING_KMH = 1;
// Without times, as the API reckons a line (lib/lineDay.js).
const LINE_KMH = 45;
// One more than a trip holds, so that too many days are refused instead of cut off.
const MOST_PARTS = 43;

/** How long each point is into the ride, without the stops. @param {Track} track @param {number[]} km */
function hoursAlong({ times }, km) {
  let hours = 0;
  return km.map((_, index) => {
    const leg = km[index] - km[index - 1];
    const legHours =
      times.length > 0 ? (times[index] - times[index - 1]) / MS_PER_HOUR : leg / LINE_KMH;
    if (leg / legHours >= STANDING_KMH) hours += legHours;
    return hours;
  });
}

/** @param {Track} track @param {number} start @param {number} end the last point, which the next part starts with */
const partOf = ({ name, points, heights, times }, start, end) => ({
  name,
  points: points.slice(start, end + 1),
  heights: heights.slice(start, end + 1),
  times: times.slice(start, end + 1),
});

/**
 * A long track in days of about the same length, none longer than wished but for the way from one
 * point to the next; even, so that no last day of a few kilometres is left.
 *
 * @param {Track} track
 * @param {{ atKm: number } | { atHours: number }} limit of a day; hours of riding, without the stops
 * @returns {Track[]}
 */
export function splitTrack(track, limit) {
  const km = kilometresAlong(track.points);
  const [along, most] = 'atKm' in limit ? [km, limit.atKm] : [hoursAlong(track, km), limit.atHours];
  const total = along[along.length - 1];
  const count = Math.min(MOST_PARTS, Math.ceil(total / most));
  const cuts = new Set([0]);
  for (let part = 1; part <= count; part += 1) {
    cuts.add(along.findLastIndex((reached) => reached <= total * (part / count)));
  }
  const bounds = [...cuts];
  if (bounds.length < 3) return [track];
  return bounds.slice(1).map((end, index) => ({
    ...partOf(track, bounds[index], end),
    name: [track.name, `${index + 1}/${bounds.length - 1}`].join(' ').trim(),
  }));
}
