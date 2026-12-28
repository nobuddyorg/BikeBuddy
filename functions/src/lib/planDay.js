// @ts-check
'use strict';

const { routeOf, stretchesOf } = require('./motorwayAllowance');
const { planOneWay, planThereAndBack, costOfWay } = require('./planRoute');
const { roundToTenth, toDayRoute, tollsAndFerries } = require('./plannedRouteResponse');
const { avoiding } = require('./roadsToAvoid');

/**
 * What the route of a trip's day is calculated from, all of it (lib/trip.js).
 *
 * @typedef {{ lat: number, lon: number }} Position
 * @typedef {{ places: Position[], motorwayKm: number,
 *   motorwayAt: import('./planRoute').MotorwayAt, curvy: boolean, transfer: boolean,
 *   avoid: Position[], avoidTolls: boolean, avoidFerries: boolean }} DayWish `places` from the start over the stops to the night
 */

/** @param {Position[]} places a loop with one stop, which leaves the choice of a way home */
const isThereAndBack = ([from, , to, ...others]) =>
  to !== undefined && others.length === 0 && from.lat === to.lat && from.lon === to.lon;

/** The shortest time is all that counts, so no motorway is one too many. */
async function planTransfer(places, { findRoutes }) {
  const [quickest] = await findRoutes({ stops: places, motorways: true, alternatives: false });
  return { ...routeOf(quickest), withinMotorwayLimit: true };
}

/** @param {DayWish} wish @param {{ findRoutes: import('./planRoute').FindRoutes }} collaborators */
function planRide({ places, motorwayKm, motorwayAt, curvy, transfer }, collaborators) {
  if (transfer) return planTransfer(places, collaborators);
  if (isThereAndBack(places)) {
    return planThereAndBack(
      {
        stops: places.slice(0, 2),
        motorwayOutKm: motorwayAt === 'end' ? 0 : motorwayKm,
        motorwayHomeKm: motorwayAt === 'start' ? 0 : motorwayKm,
        curvy,
      },
      collaborators,
    );
  }
  return planOneWay(
    { stops: places, motorwayKm, motorwayAt, costOf: costOfWay(curvy) },
    collaborators,
  );
}

/** @param {import('./motorwayAllowance').Leg[]} legs one from each place to the next */
function rideAlong(legs) {
  const reached = { pointIndex: 0, km: 0, seconds: 0 };
  const checkpoints = [{ ...reached }];
  /** @type {import('./motorwayAllowance').Height[]} */
  const heights = [];
  for (const { stretches } of legs) {
    for (const stretch of stretches) {
      for (const { km, elevation } of stretch.heights) {
        heights.push({ km: reached.km + km, elevation });
      }
      reached.pointIndex += stretch.points.length - 1;
      reached.km += stretch.km;
      reached.seconds += stretch.seconds;
    }
    checkpoints.push({ ...reached });
  }
  return { points: routeOf(legs).points, checkpoints, heights };
}

/**
 * The route of one day of a trip, ready to be stored: 1 request to the routing server for a transfer
 * day or without motorways, 2 for a loop with one stop, and at most 10 with an allowance.
 *
 * @param {DayWish} wish
 * @param {{ findRoutes: import('./planRoute').FindRoutes }} collaborators
 * @returns {Promise<import('./plannedRouteResponse').DayRoute>}
 */
async function planDay(wish, { findRoutes }) {
  const { avoid, avoidTolls, avoidFerries } = wish;
  const { legs, motorwayKm, withinMotorwayLimit } = await planRide(wish, {
    findRoutes: avoiding((request) => findRoutes({ ...request, avoid, heights: true }), {
      avoidTolls,
      avoidFerries,
    }),
  });
  return toDayRoute(rideAlong(legs), {
    motorwayKm: roundToTenth(motorwayKm),
    withinMotorwayLimit,
    ...tollsAndFerries(legs),
    hasTimeRestrictions: stretchesOf(legs).some(({ timeRestricted }) => timeRestricted),
  });
}

module.exports = { planDay };
