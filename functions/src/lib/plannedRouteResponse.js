// @ts-check
'use strict';

const { stretchesOf } = require('./motorwayAllowance');
const { curviness } = require('./routeGeometry');
const { heightFigures } = require('./routeProfile');
const { indicesToKeep, simplifyToTarget } = require('./simplify');

// As many as a stored track keeps, so a satnav accepts the download.
const MAX_ROUTE_POINTS = 5000;
// Enough to draw a whole trip with, before the rider looks at one day.
const MAX_OUTLINE_POINTS = 400;
// About every quarter of an hour of the longest day, and a few hundred bytes.
const MAX_PACE_STEPS = 100;
// Five decimals are about a metre.
const COORDINATE_SCALE = 1e5;

const roundCoordinate = (value) => Math.round(value * COORDINATE_SCALE) / COORDINATE_SCALE;
const roundToTenth = (value) => Math.round(value * 10) / 10;
const roundPoint = (point) => /** @type {[number, number]} */ (point.map(roundCoordinate));

/** @param {{ points: [number, number][], distanceKm: number, durationSeconds: number }} route */
const toRouteLine = ({ points, distanceKm, durationSeconds }) => ({
  points: simplifyToTarget(points, { targetCount: MAX_ROUTE_POINTS }).map(roundPoint),
  distanceKm: roundToTenth(distanceKm),
  durationSeconds: Math.round(durationSeconds),
});

/**
 * How far one is after how long, from the start to the end: what a day's ride is cut from.
 *
 * @param {import('./planRoute').PlannedRoute} route @returns {[number, number][]} kilometres and seconds
 */
function paceOf({ legs, durationSeconds }) {
  const stepSeconds = durationSeconds / MAX_PACE_STEPS;
  let [km, seconds, namedSeconds] = [0, 0, 0];
  /** @type {[number, number][]} */
  const pace = [[0, 0]];
  const stretches = stretchesOf(legs);
  stretches.forEach((stretch, index) => {
    km += stretch.km;
    seconds += stretch.seconds;
    if (seconds - namedSeconds < stepSeconds && index < stretches.length - 1) return;
    namedSeconds = seconds;
    pace.push([roundToTenth(km), Math.round(seconds)]);
  });
  return pace;
}

/** @typedef {[number, number]} RoadPart from and to how many kilometres from the start */

/** @param {import('./motorwayAllowance').Leg[]} legs @param {'toll' | 'ferry'} kind @returns {RoadPart[]} */
function partsWith(legs, kind) {
  let km = 0;
  /** @type {RoadPart[]} */
  const parts = [];
  for (const stretch of stretchesOf(legs)) {
    const fromKm = km;
    km += stretch.km;
    const last = parts[parts.length - 1];
    if (stretch[kind] && last?.[1] === fromKm) last[1] = km;
    else if (stretch[kind]) parts.push([fromKm, km]);
  }
  return parts.map(([from, to]) => [roundToTenth(from), roundToTenth(to)]);
}

/** @param {import('./motorwayAllowance').Leg[]} legs */
function tollsAndFerries(legs) {
  const [tolls, ferries] = [partsWith(legs, 'toll'), partsWith(legs, 'ferry')];
  return { hasToll: tolls.length > 0, hasFerry: ferries.length > 0, tolls, ferries };
}

/** @param {import('./planRoute').PlannedRoute} route */
const toPlannedRouteResponse = (route) => ({
  ...toRouteLine(route),
  motorwayKm: roundToTenth(route.motorwayKm),
  withinMotorwayLimit: route.withinMotorwayLimit,
  ...tollsAndFerries(route.legs),
  pace: paceOf(route),
});

/**
 * @typedef {{ pointIndex: number, km: number, seconds: number }} Checkpoint one place of a day's
 *   ride: how far and how long it is until there
 * @typedef {{ distanceKm: number, durationSeconds: number, motorwayKm?: number,
 *   withinMotorwayLimit?: boolean, hasToll?: boolean, hasFerry?: boolean, tolls?: RoadPart[],
 *   ferries?: RoadPart[], hasTimeRestrictions?: boolean, isLine?: true, climbMetres?: number, highestMetres?: number,
 *   curviness: number, checkpoints: Checkpoint[], profile: [number, number][],
 *   outline: [number, number][], points: [number, number][] }} DayRoute what is absent is unknown
 */

/**
 * The route of a day as it is stored: rounded, simplified, and each place still one of its points.
 *
 * @param {{ points: [number, number][], checkpoints: Checkpoint[],
 *   heights: import('./motorwayAllowance').Height[] }} ride the last checkpoint is the whole of it
 * @param {{ motorwayKm?: number, withinMotorwayLimit?: boolean, hasToll?: boolean,
 *   hasFerry?: boolean, tolls?: RoadPart[], ferries?: RoadPart[], hasTimeRestrictions?: boolean,
 *   isLine?: true }} facts
 * @returns {DayRoute}
 */
function toDayRoute({ points, checkpoints, heights }, facts) {
  const pinned = checkpoints.map(({ pointIndex }) => pointIndex);
  const kept = indicesToKeep(points, { targetCount: MAX_ROUTE_POINTS, pinned });
  const line = kept.map((index) => roundPoint(points[index]));
  const places = checkpoints.map(({ pointIndex, km, seconds }) => ({
    pointIndex: kept.indexOf(pointIndex),
    km: roundToTenth(km),
    seconds: Math.round(seconds),
  }));
  const { km: distanceKm, seconds: durationSeconds } = places[places.length - 1];
  const { profile, climbMetres, highestMetres } = heightFigures(heights);
  return {
    distanceKm,
    durationSeconds,
    ...facts,
    ...(climbMetres !== undefined && { climbMetres: Math.round(climbMetres) }),
    ...(highestMetres !== undefined && { highestMetres: Math.round(highestMetres) }),
    curviness: roundToTenth(curviness(points)),
    checkpoints: places,
    profile: profile.map(({ km, elevation }) => [roundToTenth(km), Math.round(elevation)]),
    outline: simplifyToTarget(line, { targetCount: MAX_OUTLINE_POINTS }),
    points: line,
  };
}

module.exports = {
  MAX_OUTLINE_POINTS,
  MAX_ROUTE_POINTS,
  roundPoint,
  roundToTenth,
  tollsAndFerries,
  toRouteLine,
  toPlannedRouteResponse,
  toDayRoute,
};
