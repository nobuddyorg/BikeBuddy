// @ts-check
'use strict';

const {
  routeOf,
  spendAllowance,
  spendAllowanceAtEnd,
  joinWithinLeg,
  joinRoutes,
  durationOf,
  chooseRoute,
} = require('./motorwayAllowance');
const { avoiding } = require('./roadsToAvoid');
const { curviness, placesAlong, sharedPart } = require('./routeGeometry');

// Each try costs a request to the shared routing server.
const MAX_CUTS = 3;
// Junctions lie kilometres apart, so each further cut steps back by this much more.
const JUNCTION_MARGIN_KM = 2;

/**
 * @typedef {import('./motorwayAllowance').Leg} Leg
 * @typedef {import('./motorwayAllowance').Route} Route
 * @typedef {{ lat: number, lon: number, heading?: number, through?: true }} Stop
 * @typedef {{ stops: Stop[], motorways: boolean, alternatives: boolean, avoid?: Stop[],
 *   avoidTolls?: boolean, avoidFerries?: boolean, heights?: boolean, departAt?: string }} RouteRequest
 *   no route leads over a position to `avoid`, but one may need a toll road or a ferry all the same;
 *   `departAt` is '2027-06-03T09:00' where the ride starts, without it a road that is open at certain
 *   times counts as open
 * @typedef {(request: RouteRequest) => Promise<Leg[][]>} FindRoutes the best route first; at least one
 * @typedef {'start' | 'end' | 'both'} MotorwayAt where the allowance is spent; at both ends in full
 * @typedef {Route & { withinMotorwayLimit: boolean }} PlannedRoute over the limit only where no route
 *   avoids motorways
 */

/**
 * Where a ride spends its motorway allowance, as a request for the rest of it and how to put the
 * parts together. Only for a route that exceeds the allowance.
 *
 * @typedef {(quickest: Leg[], request: { stops: Stop[], allowanceKm: number }) =>
 *   { stops: Stop[], complete: (rest: Leg[]) => Leg[] }} Cut
 */

/** @type {Cut} the way out leaves the city by motorway */
function cutWayOut(quickest, { stops, allowanceKm }) {
  const cut = spendAllowance(quickest, allowanceKm);
  return {
    stops: [cut.stop, ...stops.slice(cut.nextStop)],
    complete: (rest) => joinWithinLeg(cut.ridden, rest),
  };
}

/** @type {Cut} the way home enters it by motorway */
function cutWayHome(quickest, { stops, allowanceKm }) {
  const cut = spendAllowanceAtEnd(quickest, allowanceKm);
  return {
    stops: [...stops.slice(0, cut.previousStop + 1), cut.stop],
    complete: (rest) => joinWithinLeg(rest, cut.ridden),
  };
}

/** @type {Cut} */
function cutBothWays(quickest, { stops, allowanceKm }) {
  const out = spendAllowance(quickest, allowanceKm);
  const home = spendAllowanceAtEnd(quickest, allowanceKm);
  return {
    stops: [out.stop, ...stops.slice(out.nextStop, home.previousStop + 1), home.stop],
    complete: (rest) => joinWithinLeg(joinWithinLeg(out.ridden, rest), home.ridden),
  };
}

/** @type {Record<MotorwayAt, { cutAt: Cut, ends: number }>} */
const MOTORWAY_ENDS = {
  start: { cutAt: cutWayOut, ends: 1 },
  end: { cutAt: cutWayHome, ends: 1 },
  both: { cutAt: cutBothWays, ends: 2 },
};

/**
 * The routing server knows only "prefer" or "avoid" motorways. So one part of the ride follows the
 * route that prefers them until the allowance is used up, and the rest avoids them. The rest still
 * has to reach the nearest junction: when this overshoots, the change moves to another junction.
 *
 * @param {{ stops: Stop[], motorwayKm: number, motorwayAt: MotorwayAt,
 *   costOf: (route: Route) => number }} wish `costOf` compares alternatives
 * @param {{ findRoutes: FindRoutes }} collaborators
 * @returns {Promise<PlannedRoute>}
 */
async function planOneWay({ stops, motorwayKm, motorwayAt, costOf }, { findRoutes }) {
  const { cutAt, ends } = MOTORWAY_ENDS[motorwayAt];
  const limitKm = motorwayKm * ends;
  const alternatives = costOf !== durationOf;
  const choose = (/** @type {Leg[][]} */ routes) => {
    const route = chooseRoute(routes.map(routeOf), { allowanceKm: limitKm, costOf });
    return { ...route, withinMotorwayLimit: route.motorwayKm <= limitKm };
  };
  const avoidMotorways = async () =>
    choose(await findRoutes({ stops, motorways: false, alternatives }));
  if (motorwayKm === 0) return avoidMotorways();

  const quick = await findRoutes({ stops, motorways: true, alternatives });
  if (routeOf(quick[0]).motorwayKm <= limitKm) return choose(quick);
  // The rest of the ride still has to reach a junction, so the first cut leaves room for that.
  let cutKm = motorwayKm - JUNCTION_MARGIN_KM;
  for (let attempt = 0; attempt < MAX_CUTS && cutKm > 0; attempt++) {
    const cut = cutAt(quick[0], { stops, allowanceKm: cutKm });
    const rests = await findRoutes({ stops: cut.stops, motorways: false, alternatives });
    const route = choose(rests.map(cut.complete));
    if (route.withinMotorwayLimit) return route;
    cutKm -= route.motorwayKm - limitKm + JUNCTION_MARGIN_KM * (attempt + 1);
  }
  return avoidMotorways();
}

/** @param {boolean} curvy whether the rider prefers bends to a quick ride */
const costOfWay = (curvy) =>
  curvy ? (/** @type {Route} */ route) => -curviness(route.points) : durationOf;

/**
 * There and back, each way with its own motorway allowance. The way home takes other roads where it
 * can, which matters more to a rider than its curves.
 *
 * @param {{ stops: Stop[], motorwayOutKm: number, motorwayHomeKm: number, curvy: boolean }} wish
 * @param {{ findRoutes: FindRoutes }} collaborators
 * @returns {Promise<PlannedRoute>}
 */
async function planThereAndBack({ stops, motorwayOutKm, motorwayHomeKm, curvy }, collaborators) {
  const wayOut = await planOneWay(
    { stops, motorwayKm: motorwayOutKm, motorwayAt: 'start', costOf: costOfWay(curvy) },
    collaborators,
  );
  const isOnWayOut = placesAlong(wayOut.points);
  const wayHome = await planOneWay(
    {
      stops: [stops[stops.length - 1], stops[0]],
      motorwayKm: motorwayHomeKm,
      motorwayAt: 'end',
      costOf: (route) => sharedPart(route.points, isOnWayOut),
    },
    collaborators,
  );
  return {
    ...joinRoutes(wayOut, wayHome),
    withinMotorwayLimit: wayOut.withinMotorwayLimit && wayHome.withinMotorwayLimit,
  };
}

/**
 * @param {{ stops: Stop[], motorwayKm: number, curvy: boolean, roundTrip: boolean }
 *   & import('./roadsToAvoid').Avoided} wish
 * @param {{ findRoutes: FindRoutes }} routing
 * @returns {Promise<PlannedRoute>}
 */
function planRoute({ stops, motorwayKm, curvy, roundTrip, ...avoided }, { findRoutes }) {
  const collaborators = { findRoutes: avoiding(findRoutes, avoided) };
  return roundTrip
    ? planThereAndBack(
        { stops, motorwayOutKm: motorwayKm, motorwayHomeKm: motorwayKm, curvy },
        collaborators,
      )
    : planOneWay(
        { stops, motorwayKm, motorwayAt: 'start', costOf: costOfWay(curvy) },
        collaborators,
      );
}

module.exports = { planRoute, planOneWay, planThereAndBack, costOfWay };
