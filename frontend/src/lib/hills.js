// @ts-check

/** @typedef {[km: number, metres: number]} Height */

// Flat ground looks flat.
const LEAST_METRES = 200;
// Also the lowest valley has some ground below it.
const GROUND_SHARE = 0.12;

/** The box the hills are drawn in, stretched to where they stand. */
export const HILLS_BOX = { width: 1000, height: 100 };

/**
 * Heights as a filled shape, for the `d` of a path. `lowest` and `highest` are those of all that is drawn
 * side by side.
 *
 * @param {{ heights: Height[], fromKm: number, toKm: number, lowest: number, highest: number }} stretch
 */
export function hillsShape({ heights, fromKm, toKm, lowest, highest }) {
  const { width, height } = HILLS_BOX;
  const span = Math.max(highest - lowest, LEAST_METRES);
  const ridge = heights.map(([km, metres]) => {
    const across = (km - fromKm) / (toKm - fromKm);
    const share = GROUND_SHARE + (1 - GROUND_SHARE) * ((metres - lowest) / span);
    return `${(across * width).toFixed(1)},${((1 - share) * height).toFixed(1)}`;
  });
  return `M0,${height}L${ridge.join('L')}L${width},${height}Z`;
}

/**
 * The heights of a day.
 *
 * @param {{ profile: Height[], distanceKm: number }} route
 * @returns {string} '' where the heights are not known
 */
export function dayHills({ profile, distanceKm }) {
  if (profile.length < 2) return '';
  const metres = profile.map(([, height]) => height);
  const [lowest, highest] = [Math.min(...metres), Math.max(...metres)];
  return hillsShape({ heights: profile, fromKm: 0, toKm: distanceKm, lowest, highest });
}
