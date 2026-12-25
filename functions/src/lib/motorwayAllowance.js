// @ts-check
'use strict';

const { hopBetween } = require('./routeGeometry');

// A more winding or less repetitive route may be at most this much slower than the quickest one.
const MAX_DETOUR = 1.35;

/**
 * @typedef {import('./routeGeometry').Point} Point
 * @typedef {{ km: number, elevation: number }} Height metres above the sea, so far along the way
 * @typedef {{ motorway: boolean, km: number, seconds: number, points: Point[], heights: Height[],
 *   toll: boolean, ferry: boolean, timeRestricted: boolean }} Stretch
 *   one maneuver; its first point is the previous stretch's last
 * @typedef {{ stretches: Stretch[] }} Leg from one stop to the next
 * @typedef {{ legs: Leg[], points: Point[], distanceKm: number, durationSeconds: number,
 *   motorwayKm: number }} Route
 */

/** @param {Leg[]} legs */
const stretchesOf = (legs) => legs.flatMap((leg) => leg.stretches);

/** @param {Leg[]} legs @returns {Route} */
function routeOf(legs) {
  const stretches = stretchesOf(legs);
  const total = (/** @type {(stretch: Stretch) => number} */ valueOf) =>
    stretches.reduce((sum, stretch) => sum + valueOf(stretch), 0);
  return {
    legs,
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
      heights: stretch.heights.filter((height) => height.km <= travelledKm),
    },
  };
}

/**
 * Where a route has used up its motorway allowance: the ride until there, and what is left of it.
 *
 * @param {Leg[]} legs @param {number} allowanceKm
 * @returns {{ ridden: Leg[], stop: import('./planRoute').Stop & { heading: number },
 *   nextStop: number }} the last leg `ridden` ends at the cut; `nextStop` indexes the stops
 * @throws {RangeError} for a route that stays within the allowance
 */
function spendAllowance(legs, allowanceKm) {
  let leftKm = allowanceKm;
  for (const [legIndex, leg] of legs.entries()) {
    /** @type {Stretch[]} */
    const ridden = [];
    for (const stretch of leg.stretches) {
      if (stretch.motorway && stretch.km > leftKm) {
        const cut = startOfStretch(stretch, leftKm);
        const cutLeg = { stretches: [...ridden, cut.stretch] };
        return {
          ridden: [...legs.slice(0, legIndex), cutLeg],
          stop: cut.stop,
          nextStop: legIndex + 1,
        };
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
    stretches: stretches.toReversed().map((stretch) => ({
      ...stretch,
      points: stretch.points.toReversed(),
      heights: stretch.heights
        .toReversed()
        .map(({ km, elevation }) => ({ km: stretch.km - km, elevation })),
    })),
  }));

/**
 * The mirror image of spendAllowance for the way home: the last part of the ride, which uses up the
 * allowance, and the place and heading where the rider joins it.
 *
 * @param {Leg[]} legs @param {number} allowanceKm
 * @returns {{ ridden: Leg[], stop: import('./planRoute').Stop & { heading: number },
 *   previousStop: number }} the first leg `ridden` starts at the cut; `previousStop` indexes the stops
 */
function spendAllowanceAtEnd(legs, allowanceKm) {
  const cut = spendAllowance(reversed(legs), allowanceKm);
  const { lat, lon, heading } = cut.stop;
  return {
    ridden: reversed(cut.ridden),
    stop: { lat, lon, heading: (heading + 180) % 360 },
    previousStop: legs.length - cut.nextStop,
  };
}

/**
 * Two parts of a ride that meet between two stops, so that the leg they meet in is one again.
 *
 * @param {Leg[]} first @param {Leg[]} second
 * @returns {Leg[]}
 */
const joinWithinLeg = (first, second) => [
  ...first.slice(0, -1),
  { stretches: stretchesOf([...first.slice(-1), ...second.slice(0, 1)]) },
  ...second.slice(1),
];

/** @param {Route} first @param {Route} second starting where the first ends @returns {Route} */
const joinRoutes = (first, second) => ({
  legs: [...first.legs, ...second.legs],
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
  joinWithinLeg,
  joinRoutes,
  durationOf,
  chooseRoute,
};
