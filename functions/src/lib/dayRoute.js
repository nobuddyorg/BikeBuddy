// @ts-check
'use strict';

const { COLLECTION_ROUTE_SCHEMA_VERSION } = require('./schemaVersion');

// All of a day's route but its points, which are the bulk of it (`DayRoute`, plannedRouteResponse.js).
const SUMMARY_FIELDS = [
  'distanceKm',
  'durationSeconds',
  'motorwayKm',
  'withinMotorwayLimit',
  'hasToll',
  'hasFerry',
  'tolls',
  'ferries',
  'hasTimeRestrictions',
  'isLine',
  'climbMetres',
  'highestMetres',
  'curviness',
  'checkpoints',
  'profile',
  'outline',
];

/**
 * @typedef {import('./plannedRouteResponse').DayRoute} DayRoute
 * @typedef {{ collectionId: string, fingerprint: string }} RouteKey
 */

/** @param {RouteKey} key one item for all days of a trip that ask for the same route */
const dayRouteId = ({ collectionId, fingerprint }) => `${collectionId}_${fingerprint}`;

/** @param {RouteKey & { userId: string, route: DayRoute, createdAt: Date }} creation */
const newDayRouteDocument = ({ userId, collectionId, fingerprint, route, createdAt }) => ({
  id: dayRouteId({ collectionId, fingerprint }),
  userId,
  schemaVersion: COLLECTION_ROUTE_SCHEMA_VERSION,
  collectionId,
  fingerprint,
  ...route,
  createdAt: createdAt.toISOString(),
});

/** A projection, never a copy: what is absent was not known when the route was made. */
const figuresOf = (stored) =>
  Object.fromEntries(
    SUMMARY_FIELDS.filter((field) => stored[field] !== undefined).map((field) => [
      field,
      stored[field],
    ]),
  );

/** @returns {DayRoute} the route in a stored item, for another trip of the same rider too */
const dayRouteIn = (stored) =>
  /** @type {DayRoute} */ (
    /** @type {unknown} */ ({ ...figuresOf(stored), points: stored.points })
  );

const toRouteSummary = (stored) => ({ routeId: stored.fingerprint, ...figuresOf(stored) });
const toFullRoute = (stored) => ({ routeId: stored.fingerprint, ...dayRouteIn(stored) });

/** Of a route from before it was kept where they are. @param {DayRoute} stored */
const lacksRoadParts = ({ hasToll, hasFerry, tolls }) =>
  tolls === undefined && (hasToll === true || hasFerry === true);

module.exports = {
  SUMMARY_FIELDS,
  lacksRoadParts,
  dayRouteId,
  newDayRouteDocument,
  toRouteSummary,
  toFullRoute,
  dayRouteIn,
};
