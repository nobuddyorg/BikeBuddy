// @ts-check
'use strict';

const { gainAndLoss } = require('./parseGpx');

const MAX_PROFILE_POINTS = 200;
// Besides the first and the last height, each part of the ride gives its lowest and its highest.
const PROFILE_PARTS = (MAX_PROFILE_POINTS - 2) / 2;

/** @typedef {import('./motorwayAllowance').Height} Height */

/** @param {Height[]} part in riding order */
function extremesOf(part) {
  const lowest = part.reduce((low, height) => (height.elevation < low.elevation ? height : low));
  const highest = part.reduce((top, height) => (height.elevation > top.elevation ? height : top));
  return part.filter((height) => height === lowest || height === highest);
}

/** @param {Height[]} heights */
function thinned(heights) {
  if (heights.length <= MAX_PROFILE_POINTS) return heights;
  const between = heights.slice(1, -1);
  const partLength = Math.ceil(between.length / PROFILE_PARTS);
  const parts = Array.from({ length: Math.ceil(between.length / partLength) }, (_, index) =>
    between.slice(index * partLength, (index + 1) * partLength),
  );
  return [...heights.slice(0, 1), ...parts.flatMap(extremesOf), ...heights.slice(-1)];
}

/**
 * What the heights along a ride say of it; without any, only an empty profile, since the climb and
 * the highest place are unknown then.
 *
 * @param {Height[]} heights in riding order
 * @returns {{ profile: Height[], climbMetres?: number, highestMetres?: number }}
 */
function heightFigures(heights) {
  if (heights.length === 0) return { profile: [] };
  return {
    climbMetres: gainAndLoss(heights).gain,
    highestMetres: heights.reduce((top, { elevation }) => Math.max(top, elevation), -Infinity),
    profile: thinned(heights),
  };
}

module.exports = { MAX_PROFILE_POINTS, heightFigures };
