// @ts-check
'use strict';

const { hopBetween } = require('./routeGeometry');
const { toDayRoute } = require('./plannedRouteResponse');

// What a motorcycle averages on country roads: a line says nothing about its time.
const LINE_KMH = 45;
const SECONDS_PER_KM = 3600 / LINE_KMH;

/** @param {[number, number][]} points @returns {number[]} the kilometres ridden at each point */
function kilometresAlong(points) {
  let km = 0;
  return points.map((point, index) => {
    if (index > 0) km += hopBetween(points[index - 1], point).meters / 1000;
    return km;
  });
}

/**
 * The route of a day that follows a rider's own line exactly: measured, never calculated.
 *
 * @param {{ points: [number, number][], heights: number[] }} line at least two points; `heights` one
 *   for each, or none
 * @returns {import('./plannedRouteResponse').DayRoute}
 */
function lineDay({ points, heights }) {
  const kilometres = kilometresAlong(points);
  const lengthKm = kilometres[kilometres.length - 1];
  return toDayRoute(
    {
      points,
      checkpoints: [
        { pointIndex: 0, km: 0, seconds: 0 },
        { pointIndex: points.length - 1, km: lengthKm, seconds: lengthKm * SECONDS_PER_KM },
      ],
      heights: heights.map((elevation, index) => ({ km: kilometres[index], elevation })),
    },
    { isLine: true },
  );
}

module.exports = { lineDay };
