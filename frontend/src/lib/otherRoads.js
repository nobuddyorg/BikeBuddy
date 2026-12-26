// @ts-check

import { shapeIndexes } from './lineShape.js';
import { distanceToSegment } from './routeSection.js';

/** @typedef {[number, number]} LatLon */
/** @typedef {{ points: LatLon[], distanceKm: number, durationSeconds: number }} Road */
/**
 * @typedef {Road & { via: { lat: number, lon: number }, moreKm: number, moreSeconds: number }} OtherRoad
 *   `via` leads over it, `more…` is negative where it is shorter
 */

const KM_PER_DEGREE = 111.32;
// Compared by their shape: two whole roads of thousands of points would take seconds.
const MOST_POINTS = 300;
/** Closer than this all along, it is the same road. */
const SAME_ROAD_KM = 0.3;

/** @param {LatLon[]} points */
const shapeOf = (points) => shapeIndexes(points, MOST_POINTS).map((index) => points[index]);

/** Where a road is farthest from another. @param {LatLon[]} road @param {LatLon[]} present */
function farthestFrom(road, present) {
  const width = Math.cos((present[0][0] * Math.PI) / 180);
  const inKm = (/** @type {LatLon} */ [lat, lon]) => ({
    x: lon * width * KM_PER_DEGREE,
    y: lat * KM_PER_DEGREE,
  });
  const line = shapeOf(present).map(inKm);
  const distanceTo = (/** @type {LatLon} */ point) =>
    Math.min(...line.slice(1).map((to, index) => distanceToSegment(inKm(point), line[index], to)));
  return shapeOf(road)
    .map((point) => ({ point, km: distanceTo(point) }))
    .reduce((farthest, one) => (one.km > farthest.km ? one : farthest));
}

/**
 * The roads that are not the present one, each with the place on it that is farthest from that: a
 * route over this place takes the road.
 *
 * @param {{ roads: Road[], present: Road }} choice @returns {OtherRoad[]}
 */
export const otherRoads = ({ roads, present }) =>
  roads.flatMap((road) => {
    const { point, km } = farthestFrom(road.points, present.points);
    if (km < SAME_ROAD_KM) return [];
    return [
      {
        ...road,
        via: { lat: point[0], lon: point[1] },
        moreKm: road.distanceKm - present.distanceKm,
        moreSeconds: road.durationSeconds - present.durationSeconds,
      },
    ];
  });
