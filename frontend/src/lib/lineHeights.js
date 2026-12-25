// @ts-check

import { kilometresAlong } from './earthDistance.js';

/** @typedef {[number, number]} LatLon */
/** @typedef {{ points: LatLon[], profile: [number, number][] }} Line `profile` in kilometres and metres */

/**
 * The height at each point of a day's line, from its profile.
 *
 * @param {Line} line
 * @returns {number[]} whole metres; none where they are unknown
 */
export function heightsAlong({ points, profile }) {
  if (profile.length < 2) return [];
  const km = kilometresAlong(points);
  // The route may be a little longer than its simplified line.
  const stretch = profile[profile.length - 1][0] / (km[km.length - 1] || 1);
  let next = 1;
  return km.map((along) => {
    const reached = along * stretch;
    while (next < profile.length - 1 && profile[next][0] <= reached) next += 1;
    const [[fromKm, fromMetres], [toKm, toMetres]] = [profile[next - 1], profile[next]];
    const share = toKm > fromKm ? Math.min(1, (reached - fromKm) / (toKm - fromKm)) : 1;
    return Math.round(fromMetres + share * (toMetres - fromMetres));
  });
}
