// @ts-check
'use strict';

const { hopBetween } = require('./routeGeometry');

// A more winding or less repetitive route may be at most this much slower than the quickest one.
const MAX_DETOUR = 1.35;

/**
 * @typedef {import('./routeGeometry').Point} Point
 * @typedef {{ motorway: boolean, km: number, seconds: number, points: Point[] }} Stretch
 *   one maneuver; its first point is the previous stretch's last
 * @typedef {{ stretches: Stretch[] }} Leg from one stop to the next
 * @typedef {{ points: Point[], distanceKm: number, durationSeconds: number, motorwayKm: number }} Route
 */

/** @param {Stretch[]} stretches @returns {Route} */
function routeOf(stretches) {
  const total = (/** @type {(stretch: Stretch) => number} */ valueOf) =>
    stretches.reduce((sum, stretch) => sum + valueOf(stretch), 0);
  return {
    points: stretches.flatMap((stretch, index) =>
      index === 0 ? stretch.points : stretch.points.slice(1),
    ),
    distanceKm: total((stretch) => stretch.km),
    durationSeconds: total((stretch) => stretch.seconds),
    motorwayKm: total((stretch) => (stretch.motorway ? stretch.km : 0)),
  };
}

/** @param {Route} route */
const durationOf = (route) => route.durationSeconds;

/** @param {Leg[]} legs */
const stretchesOf = (legs) => legs.flatMap((leg) => leg.stretches);

/**
 * The part of a stretch up to about `km`, and the place and heading there.
 *
 * @param {Stretch} stretch @param {number} km
 */
function startOfStretch(stretch, km) {
  const { points } = stretch;
  let end = 1;
  let hop = hopBetween(points[0], points[1]);
  let travelledKm = hop.meters / 1000;
  while (travelledKm < km && end < points.length - 1) {
    hop = hopBetween(points[end], points[end + 1]);
    travelledKm += hop.meters / 1000;
    end += 1;
  }
  const [lat, lon] = points[end];
  return {
    stop: { lat, lon, heading: Math.round(hop.heading) % 360 },
    stretch: {
      ...stretch,
      km: travelledKm,
      seconds: (stretch.seconds * travelledKm) / stretch.km,
      points: points.slice(0, end + 1),
    },
  };
}

/**
 * Where a route has used up its motorway allowance: the ride until there, and what is left of it.
 *
 * @param {Leg[]} legs @param {number} allowanceKm
 * @returns {{ ridden: Stretch[], stop: import('./planRoute').Stop & { heading: number },
 *   nextStop: number }} `nextStop` indexes the stops
 * @throws {RangeError} for a route that stays within the allowance
 */
function spendAllowance(legs, allowanceKm) {
  /** @type {Stretch[]} */
  const ridden = [];
  let leftKm = allowanceKm;
  for (const [legIndex, leg] of legs.entries()) {
    for (const stretch of leg.stretches) {
      if (stretch.motorway && stretch.km > leftKm) {
        const cut = startOfStretch(stretch, leftKm);
        return { ridden: [...ridden, cut.stretch], stop: cut.stop, nextStop: legIndex + 1 };
      }
      ridden.push(stretch);
      if (stretch.motorway) leftKm -= stretch.km;
    }
  }
  throw new RangeError('the route stays within the allowance');
}

/** @param {Leg[]} legs @returns {Leg[]} the same way ridden in the other direction */
const reversed = (legs) =>
  legs.toReversed().map(({ stretches }) => ({
    stretches: stretches
      .toReversed()
      .map((stretch) => ({ ...stretch, points: stretch.points.toReversed() })),
  }));

/**
 * The mirror image of spendAllowance for the way home: the last part of the ride, which uses up the
 * allowance, and the place and heading where the rider joins it.
 *
 * @param {Leg[]} legs @param {number} allowanceKm
 * @returns {{ ridden: Stretch[], stop: import('./planRoute').Stop }}
 */
function spendAllowanceAtEnd(legs, allowanceKm) {
  const cut = spendAllowance(reversed(legs), allowanceKm);
  const { lat, lon, heading } = cut.stop;
  return {
    ridden: stretchesOf(reversed([{ stretches: cut.ridden }])),
    stop: { lat, lon, heading: (heading + 180) % 360 },
  };
}

/** @param {Route} first @param {Route} second starting where the first ends @returns {Route} */
const joinRoutes = (first, second) => ({
  points: [...first.points, ...second.points],
  distanceKm: first.distanceKm + second.distanceKm,
  durationSeconds: first.durationSeconds + second.durationSeconds,
  motorwayKm: first.motorwayKm + second.motorwayKm,
});

/**
 * @param {Route[]} routes at least one
 * @param {{ allowanceKm: number, costOf: (route: Route) => number }} preferences
 * @returns {Route} the cheapest route within the allowance that is not much slower than the quickest
 *   one; the one with the least motorway if none fits
 */
function chooseRoute(routes, { allowanceKm, costOf }) {
  const least = (/** @type {Route[]} */ options, /** @type {(route: Route) => number} */ valueOf) =>
    options.reduce((best, route) => (valueOf(route) < valueOf(best) ? route : best));
  const fitting = routes.filter((route) => route.motorwayKm <= allowanceKm);
  if (fitting.length === 0) return least(routes, (route) => route.motorwayKm);
  const longestSeconds = least(fitting, durationOf).durationSeconds * MAX_DETOUR;
  return least(
    fitting.filter((route) => route.durationSeconds <= longestSeconds),
    costOf,
  );
}

module.exports = {
  routeOf,
  stretchesOf,
  spendAllowance,
  spendAllowanceAtEnd,
  joinRoutes,
  durationOf,
  chooseRoute,
};
