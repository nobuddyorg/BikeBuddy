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

/**
 * A part of a line made ready for linesNear, once for as long as it stays the same. Each section
 * starts with the point the one before ends with.
 *
 * @param {Point[]} part
 * @returns {Section[]}
 */
export const sectionsOf = (part) =>
  Array.from({ length: Math.ceil((part.length - 1) / SECTION_LENGTH) }, (_, index) => {
    const start = index * SECTION_LENGTH;
    const points = part.slice(start, start + SECTION_LENGTH + 1);
    return { points, box: boxAround(points) };
  });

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
 * @param {{
 *   lines: { id: string, sections: Section[] }[], point: Point, reachPx: number, pxPerUnit?: number,
 * }} tap `pxPerUnit` is how many pixels on the screen a step of 1 in `lines` and `point` makes
 * @returns {Hit[]}
 */
export function linesNear({ lines, point, reachPx, pxPerUnit = 1 }) {
  const reach = reachPx / pxPerUnit;
  const isNear = (/** @type {Section} */ { box }) => isNearBox({ box, point, reach });
  const hits = lines
    .map(({ id, sections }) => ({
      id,
      distancePx: pxPerUnit * distanceToSections(point, sections.filter(isNear)),
    }))
    .filter(({ distancePx }) => distancePx <= reachPx);
  const nearestPx = Math.min(...hits.map(({ distancePx }) => distancePx));
  // In whole pixels: there and back on one road are in the order of the lines, not of rounding errors.
  return hits
    .filter(({ distancePx }) => distancePx - nearestPx <= OVERLAP_PX)
    .sort((one, other) => Math.round(one.distancePx) - Math.round(other.distancePx));
}

/** What the chooser lists, and how many more there are. @param {{ hits: Hit[], most?: number }} choice */
export const chooserEntries = ({ hits, most = 6 }) => ({
  shown: hits.slice(0, most),
  moreCount: Math.max(0, hits.length - most),
});

const CHOOSER_GAP_PX = 14;
const EDGE_MARGIN_PX = 8;

/** As near to the wanted place as the frame leaves room for. */
const within = (/** @type {{ wanted: number, size: number, frame: number }} */ along) =>
  Math.max(EDGE_MARGIN_PX, Math.min(along.wanted, along.frame - along.size - EDGE_MARGIN_PX));

/**
 * Where the corner of the chooser goes: below the finger, above it where there is no room, and over
 * it only where neither fits.
 *
 * @param {{ at: Point, size: { width: number, height: number }, frame: { width: number, height: number } }} chooser
 * @returns {Point}
 */
export function chooserCorner({ at, size, frame }) {
  const below = at.y + CHOOSER_GAP_PX;
  const above = at.y - CHOOSER_GAP_PX - size.height;
  const fitsBelow = below + size.height + EDGE_MARGIN_PX <= frame.height;
  const wanted = !fitsBelow && above >= EDGE_MARGIN_PX ? above : below;
  return {
    x: within({ wanted: at.x - size.width / 2, size: size.width, frame: frame.width }),
    y: within({ wanted, size: size.height, frame: frame.height }),
  };
}
