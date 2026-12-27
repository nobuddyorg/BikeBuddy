// @ts-check

import { kilometresAlong } from './earthDistance.js';

/** @typedef {[km: number, metres: number]} Height */
/** @typedef {{ partId: string, colour: string, heights: Height[] }} Ridden what one part went up and down, `km` from its own start */
/** @typedef {{ partId: string, colour: string, fromKm: number, toKm: number, lowest: number, highest: number, heights: Height[] }} Band `heights` with `km` from the start of all */

/** A ride takes at most the width of a panel: finer steps than these are not to be seen. */
const STEPS = 150;
/** Each is a file to read, and a year may hold hundreds. */
const MOST_RIDES = 40;

/** @param {string[]} tourIds */
export const fitsProfile = (tourIds) => tourIds.length <= MOST_RIDES;

const lengthOf = (/** @type {Height[]} */ heights) => heights[heights.length - 1]?.[0] ?? 0;

/** Each behind the one before. @param {Height[][]} stretches @returns {Height[]} */
export function heightsBehind(stretches) {
  let startKm = 0;
  return stretches.flatMap((heights) => {
    const fromKm = startKm;
    startKm += lengthOf(heights);
    return heights.map(([km, metres]) => /** @type {Height} */ ([fromKm + km, metres]));
  });
}

/** The lowest and the highest of each step, so that no summit and no valley is lost. @param {Height[]} heights */
function thinned(heights) {
  const totalKm = lengthOf(heights);
  /** @type {Map<number, { low: Height, high: Height }>} */
  const steps = new Map();
  for (const height of heights) {
    const step = Math.floor((height[0] / totalKm) * STEPS);
    const { low, high } = steps.get(step) ?? { low: height, high: height };
    steps.set(step, {
      low: height[1] < low[1] ? height : low,
      high: height[1] > high[1] ? height : high,
    });
  }
  const kept = new Set([...steps.values()].flatMap(({ low, high }) => [low, high]));
  // The ends as well: there a ride meets the next one.
  return heights.filter(
    (height, index) => kept.has(height) || index === 0 || index === heights.length - 1,
  );
}

/**
 * The heights of a recording, as fine as they can be drawn.
 *
 * @param {{ points: [number, number][], heights: number[] }[]} tracks as `readGpx` answers them
 * @returns {Height[]} none where the recording has none
 */
export const heightsOfTracks = (tracks) =>
  thinned(
    heightsBehind(
      tracks
        .filter(({ heights }) => heights.length > 0)
        .map(({ points, heights }) =>
          kilometresAlong(points).map((km, index) => /** @type {Height} */ ([km, heights[index]])),
        ),
    ),
  );

/** @param {{ lowest: number, highest: number }[]} ranges */
const rangeOf = (ranges) => ({
  lowest: Math.min(...ranges.map(({ lowest }) => lowest)),
  highest: Math.max(...ranges.map(({ highest }) => highest)),
});

/**
 * The heights of all parts one behind the other, as bands of one profile.
 *
 * A part without heights has no band; without bands there is nothing to draw.
 *
 * @type {(ridden: Ridden[]) => { km: number, lowest: number, highest: number, bands: Band[] }}
 */
export function joinedProfile(ridden) {
  let km = 0;
  const bands = ridden
    .filter(({ heights }) => lengthOf(heights) > 0)
    .map(({ heights, ...part }) => {
      const fromKm = km;
      km += lengthOf(heights);
      return {
        ...part,
        fromKm,
        toKm: km,
        ...rangeOf(heights.map(([, metres]) => ({ lowest: metres, highest: metres }))),
        heights: heights.map(([along, metres]) => /** @type {Height} */ ([fromKm + along, metres])),
      };
    });
  if (bands.length === 0) return { km, lowest: 0, highest: 0, bands };
  return { km, ...rangeOf(bands), bands };
}
