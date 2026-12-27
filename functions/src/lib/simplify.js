// @ts-check
'use strict';

const METERS_PER_DEGREE_LATITUDE = 111320;
// Winding rides stay below 30. Deeper than this, a line that loses one point per split is halved instead.
const MAX_SPLIT_DEPTH = 64;

// Flat-earth approximation, fine at track scale.
function metersPerDegree(latitude) {
  const latitudeRadians = (latitude * Math.PI) / 180;
  return {
    latitude: METERS_PER_DEGREE_LATITUDE,
    longitude: METERS_PER_DEGREE_LATITUDE * Math.cos(latitudeRadians),
  };
}

function perpendicularDistanceMeters(point, { start, end }) {
  const scale = metersPerDegree(start[0]);
  const pointX = (point[1] - start[1]) * scale.longitude;
  const pointY = (point[0] - start[0]) * scale.latitude;
  const segmentX = (end[1] - start[1]) * scale.longitude;
  const segmentY = (end[0] - start[0]) * scale.latitude;

  const segmentLengthSquared = segmentX * segmentX + segmentY * segmentY;
  if (segmentLengthSquared === 0) return Math.hypot(pointX, pointY);

  const projection = Math.max(
    0,
    Math.min(1, (pointX * segmentX + pointY * segmentY) / segmentLengthSquared),
  );
  return Math.hypot(pointX - projection * segmentX, pointY - projection * segmentY);
}

const middleOf = ({ start, end }) => Math.floor((start + end) / 2);

function farthestFromChord(points, { start, end }) {
  const chord = { start: points[start], end: points[end] };
  let maximumDistance = 0;
  // Where no point stands out, halving keeps 5000 equal points from being searched 5000 times.
  let index = middleOf({ start, end });
  for (let candidate = start + 1; candidate < end; candidate++) {
    const distance = perpendicularDistanceMeters(points[candidate], chord);
    if (distance > maximumDistance) {
      maximumDistance = distance;
      index = candidate;
    }
  }
  return { index, distance: maximumDistance };
}

/**
 * Douglas-Peucker in one pass: each point's rank is the largest tolerance at which the algorithm
 * still keeps it, capped by the rank of the split that exposed it, so a kept point's ancestors are
 * kept too. The endpoints rank Infinity, and so do the `pinned` ones, which split the line first.
 */
function douglasPeuckerRanks(points, pinned) {
  const ranks = new Float64Array(points.length);
  const bounds = [0, ...pinned, points.length - 1];
  for (const bound of bounds) ranks[bound] = Infinity;
  const pending = bounds
    .slice(1)
    .map((end, index) => ({ start: bounds[index], end, cap: Infinity, depth: 0 }));
  while (pending.length > 0) {
    const { start, end, cap, depth } =
      /** @type {{ start: number, end: number, cap: number, depth: number }} */ (pending.pop());
    if (end - start < 2) continue;
    const farthest = farthestFromChord(points, { start, end });
    const rank = Math.min(farthest.distance, cap);
    const split = depth < MAX_SPLIT_DEPTH ? farthest.index : middleOf({ start, end });
    ranks[split] = rank;
    pending.push(
      { start, end: split, cap: rank, depth: depth + 1 },
      { start: split, end, cap: rank, depth: depth + 1 },
    );
  }
  return ranks;
}

/**
 * Which points to keep, in their order: `targetCount` or all there are, the ones Douglas-Peucker keeps
 * longest as its tolerance grows, and every one of `pinned`, which ascend and are at most as many.
 *
 * @param {[number, number][]} points
 * @param {{ targetCount: number, pinned?: number[] }} options
 */
function indicesToKeep(points, { targetCount, pinned = [] }) {
  const ranks = douglasPeuckerRanks(points, pinned);
  // A stable sort over ascending indices keeps the earliest of equally ranked points.
  return points
    .map((_, index) => index)
    .sort((left, right) => ranks[right] - ranks[left])
    .slice(0, targetCount)
    .sort((left, right) => left - right);
}

function simplifyToTarget(points, { targetCount }) {
  if (targetCount < 2 || points.length <= targetCount) return points;
  return indicesToKeep(points, { targetCount }).map((index) => points[index]);
}

module.exports = { indicesToKeep, simplifyToTarget, perpendicularDistanceMeters };
