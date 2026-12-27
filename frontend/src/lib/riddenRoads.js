// @ts-check

import { shapeIndexes } from './lineShape.js';

/** A line needs its two ends. */
const LEAST_POINTS = 2;

/**
 * The lines of all rides for one pale layer, thinned out where they are too many points for a phone:
 * each by the same share, and the last ones left out where there are more lines than that leaves room for.
 *
 * @param {[number, number][][]} lines @param {{ mostPoints: number }} budget
 * @returns {[number, number][][]}
 */
export function riddenLines(lines, { mostPoints }) {
  const drawable = lines
    .filter(({ length }) => length >= LEAST_POINTS)
    .slice(0, Math.floor(mostPoints / LEAST_POINTS));
  const pointCount = drawable.reduce((sum, { length }) => sum + length, 0);
  if (pointCount <= mostPoints) return drawable;
  const share = (mostPoints - LEAST_POINTS * drawable.length) / pointCount;
  return drawable.map((line) =>
    shapeIndexes(line, LEAST_POINTS + Math.floor(share * line.length)).map((index) => line[index]),
  );
}
