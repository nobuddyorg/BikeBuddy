// @ts-check

import { distanceToSegment } from './routeSection.js';

/** @typedef {[number, number]} LatLon */
/** @typedef {{ x: number, y: number }} Point */

// Looked through piece by piece: over a whole long line the time would grow with its square.
const PIECE_LENGTH = 100;
const SHORT_LINE = 1000;

/** On a flat map true to shape around the start: enough to compare distances. @param {LatLon[]} points @returns {Point[]} */
function flat(points) {
  const width = Math.cos((points[0][0] * Math.PI) / 180);
  return points.map(([lat, lon]) => ({ x: lon * width, y: lat }));
}

/** The point farthest from the straight line between two others, always one between them. @param {Point[]} points @param {number} start @param {number} end */
function farthest(points, start, end) {
  let index = start + 1;
  let distance = -1;
  for (let candidate = start + 1; candidate < end; candidate += 1) {
    const candidateDistance = distanceToSegment(points[candidate], points[start], points[end]);
    if (candidateDistance > distance) {
      index = candidate;
      distance = candidateDistance;
    }
  }
  return { index, distance };
}

/**
 * How much each point matters to the shape: Douglas-Peucker's tolerance up to which it stays, and
 * never more than that of the point it was found through. The ends of the pieces always stay.
 *
 * @param {Point[]} points @param {number} pieceLength
 */
function ranksOf(points, pieceLength) {
  const ranks = new Float64Array(points.length).fill(Infinity);
  const pending = [];
  for (const start of points.keys()) {
    if (start % pieceLength > 0) continue;
    pending.push({ start, end: Math.min(points.length - 1, start + pieceLength), cap: Infinity });
  }
  for (let piece = pending.pop(); piece; piece = pending.pop()) {
    const { start, end, cap } = piece;
    if (end - start < 2) continue;
    const { index, distance } = farthest(points, start, end);
    ranks[index] = Math.min(distance, cap);
    pending.push(
      { start, end: index, cap: ranks[index] },
      { start: index, end, cap: ranks[index] },
    );
  }
  return ranks;
}

/** @param {LatLon[]} points @param {{ most: number, pieceLength: number }} limits */
function shapeWithin(points, { most, pieceLength }) {
  const ranks = ranksOf(flat(points), pieceLength);
  return points
    .map((_, index) => index)
    .sort((one, other) => ranks[other] - ranks[one])
    .slice(0, most)
    .sort((one, other) => one - other);
}

/**
 * The points that keep the shape of a line best, the first and the last among them.
 *
 * @param {LatLon[]} points
 * @param {number} most at least 2
 * @returns {number[]} their places in `points`, in its order
 */
export function shapeIndexes(points, most) {
  if (points.length <= most) return points.map((_, index) => index);
  if (points.length <= SHORT_LINE) return shapeWithin(points, { most, pieceLength: SHORT_LINE });
  const enough = Math.max(most, SHORT_LINE, (2 * points.length) / PIECE_LENGTH);
  const kept = shapeWithin(points, { most: enough, pieceLength: PIECE_LENGTH });
  const line = kept.map((index) => points[index]);
  return shapeIndexes(line, most).map((index) => kept[index]);
}
