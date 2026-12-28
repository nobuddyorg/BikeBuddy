// @ts-check
'use strict';

const { NOT_CHECKED, closureAnswer } = require('./closureAnswer');
const { routeOf, stretchesOf } = require('./motorwayAllowance');
const { roundPoint } = require('./plannedRouteResponse');
const { placesAlong, placesApart, sharedPart } = require('./routeGeometry');
const { NoRouteError } = require('./valhalla');

// The rider's own road is simplified and may join it on the way.
const OWN_ROAD_SHARE = 0.5;

/** @typedef {import('./routeGeometry').Point} Point */
/** @typedef {import('./planRoute').FindRoutes} FindRoutes */

/** @param {FindRoutes} findRoutes @param {import('./planRoute').RouteRequest} request none where no way is left */
async function routesAtThatTime(findRoutes, request) {
  try {
    const [legs] = await findRoutes(request);
    return [routeOf(legs)];
  } catch (failure) {
    if (failure instanceof NoRouteError) return [];
    throw failure;
  }
}

/**
 * Whether a road of the day is closed when the rider is there: the same ride is asked for once at any
 * time and once at that time, and the second goes elsewhere. The first has to lead over a road of the
 * rider's that is not always open: a curvier one than the quickest cannot be compared.
 *
 * @param {{ wish: import('./planDay').DayWish, points: Point[], departAt: string }} day `points` of
 *   its stored route, `departAt` as in `RouteRequest`
 * @param {{ findRoutes: FindRoutes }} collaborators 2 requests at most
 * @returns {Promise<import('./closureAnswer').ClosureAnswer>}
 */
async function checkClosures({ wish, points, departAt }, { findRoutes }) {
  const { places, avoid, avoidTolls, avoidFerries, transfer } = wish;
  const roads = { avoid, avoidTolls, avoidFerries, motorways: transfer };
  const request = { stops: places, ...roads, alternatives: false };
  const [legs] = await findRoutes(request);
  const isOnRidersRoad = placesAlong(points);
  const timed = stretchesOf(legs).filter(
    (stretch) =>
      stretch.timeRestricted && sharedPart(stretch.points, isOnRidersRoad) > OWN_ROAD_SHARE,
  );
  if (timed.length === 0) return NOT_CHECKED;

  const routes = await routesAtThatTime(findRoutes, { ...request, departAt });
  const isRiddenThen = placesAlong(routes.flatMap((route) => route.points));
  const left = timed
    .map((stretch) => placesApart(stretch.points, isRiddenThen))
    .find((places) => places.length > 0);
  if (!left) return { closed: false };
  const [lat, lon] = roundPoint(left[Math.floor(left.length / 2)]);
  return closureAnswer({ always: routeOf(legs), then: routes[0], at: { lat, lon } });
}

module.exports = { checkClosures };
