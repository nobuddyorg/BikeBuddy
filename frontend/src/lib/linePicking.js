// @ts-check

import { distanceToSegment } from './routeSection.js';

/** @typedef {import('./routeSection.js').Point} Point */
/** @typedef {{ minX: number, minY: number, maxX: number, maxY: number }} Box */
/** @typedef {{ points: Point[], box: Box }} Section */
/** @typedef {{ id: string, distancePx: number }} Hit */

// Few enough points that a box spares most of a long line, enough that the boxes stay few.
const SECTION_LENGTH = 50;
// Lines this close to the nearest one could each be the one that was meant.
const OVERLAP_PX = 4;

/** No points are near nothing. @param {Point[]} points @returns {Box} */
export function boxAround(points) {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  // Not Math.min(...points): a long ride has more points than a call takes arguments.
  for (const { x, y } of points) {
    box.minX = Math.min(box.minX, x);
    box.minY = Math.min(box.minY, y);
    box.maxX = Math.max(box.maxX, x);
    box.maxY = Math.max(box.maxY, y);
  }
  return box;
}

/** @param {{ box: Box, point: Point, reach: number }} where */
export const isNearBox = ({ box, point, reach }) =>
  point.x >= box.minX - reach &&
  point.x <= box.maxX + reach &&
  point.y >= box.minY - reach &&
  point.y <= box.maxY + reach;

/** Each starts with the point the one before ends with. @param {Point[]} part @returns {Section[]} */
const sectionsOf = (part) =>
  Array.from({ length: Math.ceil((part.length - 1) / SECTION_LENGTH) }, (_, index) => {
    const start = index * SECTION_LENGTH;
    const points = part.slice(start, start + SECTION_LENGTH + 1);
    return { points, box: boxAround(points) };
  });

/**
 * A line made ready for linesNear, once for each time it is drawn. Between two parts nothing was
 * ridden, so no line leads there.
 *
 * @param {{ id: string, parts: Point[][] }} line in screen pixels
 */
export const pickableLine = ({ id, parts }) => ({ id, sections: parts.flatMap(sectionsOf) });

/** @param {Point} point @param {Section[]} sections */
const distanceToSections = (point, sections) =>
  sections
    .flatMap(({ points }) =>
      points.slice(1).map((to, index) => distanceToSegment(point, points[index], to)),
    )
    .reduce((nearest, distance) => Math.min(nearest, distance), Infinity);

/**
 * The lines a tap may mean, nearest first: the nearest one in reach, and those that lie over it or
 * right beside it.
 *
 * @param {{ lines: ReturnType<typeof pickableLine>[], point: Point, reachPx: number }} tap
 * @returns {Hit[]}
 */
export function linesNear({ lines, point, reachPx }) {
  const isNear = (/** @type {Section} */ { box }) => isNearBox({ box, point, reach: reachPx });
  const hits = lines
    .map(({ id, sections }) => ({
      id,
      distancePx: distanceToSections(point, sections.filter(isNear)),
    }))
    .filter(({ distancePx }) => distancePx <= reachPx)
    .sort((one, other) => one.distancePx - other.distancePx);
  return hits.filter(({ distancePx }) => distancePx - hits[0].distancePx <= OVERLAP_PX);
}

/** What the chooser lists, and how many more there are. @param {{ hits: Hit[], most?: number }} choice */
export const chooserEntries = ({ hits, most = 6 }) => ({
  shown: hits.slice(0, most),
  moreCount: Math.max(0, hits.length - most),
});
