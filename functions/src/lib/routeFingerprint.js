// @ts-check
'use strict';

const { createHash } = require('node:crypto');
const { routeDays } = require('./trip');

// Raised when the same wish is to give another route: every stored one is calculated anew then.
const ROUTE_RULES = 1;

const hashOf = (parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const pairOf = ({ lat, lon }) => [lat, lon];
const byPosition = (left, right) => left[0] - right[0] || left[1] - right[1];

/** @param {string} lineId */
const lineFingerprint = (lineId) => hashOf(['line', lineId]);

/** @param {import('./planDay').DayWish} wish */
function wishFingerprint({ places, motorwayKm, motorwayAt, curvy, transfer, avoid, ...avoided }) {
  return hashOf([
    ROUTE_RULES,
    places.map(pairOf),
    motorwayKm,
    motorwayAt,
    curvy,
    transfer,
    avoid.map(pairOf).toSorted(byPosition),
    // Only where they are set, so that a route from before there were these settings is still found.
    ...(avoided.avoidTolls ? ['noTolls'] : []),
    ...(avoided.avoidFerries ? ['noFerries'] : []),
  ]);
}

/**
 * What tells the route of a day; the app compares it and never works it out.
 *
 * @param {Pick<import('./trip').DayReading, 'lineId' | 'wish'>} day one with a route
 */
const fingerprintOf = ({ lineId, wish }) =>
  wish ? wishFingerprint(wish) : lineFingerprint(/** @type {string} */ (lineId));

/**
 * Which route each day with one has.
 *
 * @param {import('./tripSchema').Trip} trip
 * @returns {{ dayId: string, routeId: string }[]}
 */
const dayRoutesOf = (trip) =>
  routeDays(trip).map((day) => ({ dayId: day.dayId, routeId: fingerprintOf(day) }));

module.exports = { lineFingerprint, fingerprintOf, dayRoutesOf };
