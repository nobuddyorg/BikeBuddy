// @ts-check
'use strict';

const {
  routeOf,
  stretchesOf,
  spendAllowance,
  spendAllowanceAtEnd,
  joinRoutes,
  durationOf,
  chooseRoute,
} = require('./motorwayAllowance');
const { curviness, sharedPart } = require('./routeGeometry');

// Each try costs a request to the shared routing server.
const MAX_CUTS = 3;
// Junctions lie kilometres apart, so each further cut steps back by this much more.
const JUNCTION_MARGIN_KM = 2;

/**
 * @typedef {import('./motorwayAllowance').Leg} Leg
 * @typedef {import('./motorwayAllowance').Route} Route
 * @typedef {import('./motorwayAllowance').Stretch} Stretch
 * @typedef {{ lat: number, lon: number, heading?: number }} Stop
 * @typedef {(request: { stops: Stop[], motorways: boolean, alternatives: boolean }) => Promise<Leg[][]>} FindRoutes
 *   the best route first; at least one
 */

/**
 * Where a direction spends its motorway allowance, as a request for the rest of the ride and how to
 * put both parts together. Only for a route that exceeds the allowance.
 *
 * @typedef {(quickest: Leg[], request: { stops: Stop[], allowanceKm: number }) =>
 *   { stops: Stop[], complete: (rest: Stretch[]) => Stretch[] }} Cut
 */

/** @type {Cut} the way out leaves the city by motorway */
function cutWayOut(quickest, { stops, allowanceKm }) {
  const cut = spendAllowance(quickest, allowanceKm);
  return {
    stops: [cut.stop, ...stops.slice(cut.nextStop)],
    complete: (rest) => [...cut.ridden, ...rest],
  };
}

/** @type {Cut} the way home enters it by motorway */
function cutWayHome(quickest, { stops, allowanceKm }) {
  const cut = spendAllowanceAtEnd(quickest, allowanceKm);
  return { stops: [stops[0], cut.stop], complete: (rest) => [...rest, ...cut.ridden] };
}

/**
 * The routing server knows only "prefer" or "avoid" motorways. So one part of the ride follows the
 * route that prefers them until the allowance is used up, and the rest avoids them. The rest still
 * has to reach the nearest junction: when this overshoots, the change moves to another junction.
 *
 * @param {{ stops: Stop[], motorwayKm: number, costOf: (route: Route) => number, cutAt: Cut }} wish `costOf`
 *   compares alternatives
 * @param {{ findRoutes: FindRoutes }} collaborators
 * @returns {Promise<Route>} `motorwayKm` exceeds the wish only where no route avoids motorways
 */
async function planOneWay({ stops, motorwayKm: allowanceKm, costOf, cutAt }, { findRoutes }) {
  const alternatives = costOf !== durationOf;
  const choose = (
    /** @type {Leg[][]} */ routes,
    complete = (/** @type {Stretch[]} */ all) => all,
  ) =>
    chooseRoute(
      routes.map((legs) => routeOf(complete(stretchesOf(legs)))),
      { allowanceKm, costOf },
    );
  const avoidMotorways = async () =>
    choose(await findRoutes({ stops, motorways: false, alternatives }));
  if (allowanceKm === 0) return avoidMotorways();

  const quick = await findRoutes({ stops, motorways: true, alternatives });
  if (routeOf(stretchesOf(quick[0])).motorwayKm <= allowanceKm) return choose(quick);
  // The rest of the ride still has to reach a junction, so the first cut leaves room for that.
  let cutKm = allowanceKm - JUNCTION_MARGIN_KM;
  for (let attempt = 0; attempt < MAX_CUTS && cutKm > 0; attempt++) {
    const cut = cutAt(quick[0], { stops, allowanceKm: cutKm });
    const rests = await findRoutes({ stops: cut.stops, motorways: false, alternatives });
    const route = choose(rests, cut.complete);
    if (route.motorwayKm <= allowanceKm) return route;
    cutKm -= route.motorwayKm - allowanceKm + JUNCTION_MARGIN_KM * (attempt + 1);
  }
  return avoidMotorways();
}

/** @param {Route} route */
const straightness = (route) => -curviness(route.points);

/**
 * A round trip has a way out and a way home, each with the whole motorway allowance. The way home
 * takes other roads where it can, which matters more to a rider than its curves.
 *
 * @param {{ stops: Stop[], motorwayKm: number, curvy: boolean, roundTrip: boolean }} wish
 * @param {{ findRoutes: FindRoutes }} collaborators
 * @returns {Promise<Route & { withinMotorwayLimit: boolean }>}
 */
async function planRoute({ stops, motorwayKm, curvy, roundTrip }, collaborators) {
  const wayOut = await planOneWay(
    { stops, motorwayKm, costOf: curvy ? straightness : durationOf, cutAt: cutWayOut },
    collaborators,
  );
  if (!roundTrip) return { ...wayOut, withinMotorwayLimit: wayOut.motorwayKm <= motorwayKm };
  const lastStop = stops[stops.length - 1];
  const wayHome = await planOneWay(
    {
      stops: [lastStop, stops[0]],
      motorwayKm,
      costOf: (route) => sharedPart(route.points, wayOut.points),
      cutAt: cutWayHome,
    },
    collaborators,
  );
  return {
    ...joinRoutes(wayOut, wayHome),
    withinMotorwayLimit: Math.max(wayOut.motorwayKm, wayHome.motorwayKm) <= motorwayKm,
  };
}

module.exports = { planRoute };
