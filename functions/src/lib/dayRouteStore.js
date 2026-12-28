// @ts-check
'use strict';

const db = require('./db');
const { SUMMARY_FIELDS, dayRouteId, newDayRouteDocument } = require('./dayRoute');
const { dayRoutesOf } = require('./routeFingerprint');
const { settleAllLimited } = require('./settle');

// About 30 MB for a rider with the longest routes there can be.
const MAX_ROUTES_PER_USER = 300;
// An undo, or an import still under way, may name a route again that no trip names just now.
const UNUSED_ROUTE_KEPT_MS = 60 * 60 * 1000;
const DELETE_CONCURRENCY = 10;

const SUMMARIES_QUERY =
  `SELECT ${['fingerprint', ...SUMMARY_FIELDS].map((field) => 'c.' + field).join(', ')} ` +
  'FROM c WHERE c.userId = @userId AND ARRAY_CONTAINS(@ids, c.id)';
const DISTANCES_QUERY =
  'SELECT c.id, c.distanceKm FROM c WHERE c.userId = @userId AND ARRAY_CONTAINS(@ids, c.id)';
const SAME_ROUTE_QUERY =
  'SELECT TOP 1 * FROM c WHERE c.userId = @userId AND c.fingerprint = @fingerprint';
const IDS_OF_TRIP_QUERY =
  'SELECT c.id FROM c WHERE c.userId = @userId AND c.collectionId = @collectionId';
const COUNT_QUERY = 'SELECT VALUE COUNT(1) FROM c WHERE c.userId = @userId';
const OLD_IDS_QUERY = 'SELECT c.id FROM c WHERE c.userId = @userId AND c.createdAt < @before';
// Only what tells the routes of its days.
const TRIPS_QUERY =
  'SELECT c.id, c.start, c.defaults, c.days, c.stays ' +
  'FROM c WHERE c.userId = @userId AND c.kind = @kind';

/** @param {any} container @param {{ userId: string, ids: string[] }} deletion */
const deleteRoutes = (container, { userId, ids }) =>
  settleAllLimited(
    ids.map((id) => () => db.deleteItemIfExists(container, { id, partitionKey: userId })),
    { limit: DELETE_CONCURRENCY, failureMessage: 'Some routes of the trip were not deleted' },
  );

/**
 * The routes of a trip that are stored, without their points: one query over at most 28 items.
 *
 * @param {any} container
 * @param {{ userId: string, collectionId: string, routeIds: string[] }} trip
 */
const readRouteSummaries = (container, { userId, collectionId, routeIds }) =>
  db.queryUserItems(container, {
    userId,
    query: SUMMARIES_QUERY,
    parameters: [
      {
        name: '@ids',
        value: routeIds.map((fingerprint) => dayRouteId({ collectionId, fingerprint })),
      },
    ],
  });

/**
 * How long the days of several trips are, in one query. A trip has no distance as long as one of its
 * days waits for its route.
 *
 * @param {() => any} container opened only where a trip has days to ride
 * @param {{ userId: string, trips: any[] }} riders
 * @returns {Promise<Map<string, number>>} kilometres by the id of the trip
 */
async function readTripDistances(container, { userId, trips }) {
  const routesOfTrips = trips
    .map((trip) => ({
      tripId: trip.id,
      ids: dayRoutesOf(trip).map(({ routeId }) =>
        dayRouteId({ collectionId: trip.id, fingerprint: routeId }),
      ),
    }))
    .filter(({ ids }) => ids.length > 0);
  if (routesOfTrips.length === 0) return new Map();
  const routes = await db.queryUserItems(container(), {
    userId,
    query: DISTANCES_QUERY,
    parameters: [{ name: '@ids', value: routesOfTrips.flatMap(({ ids }) => ids) }],
  });
  const kmById = new Map(routes.map(({ id, distanceKm }) => [id, distanceKm]));
  return new Map(
    routesOfTrips
      .filter(({ ids }) => ids.every((id) => kmById.has(id)))
      .map(({ tripId, ids }) => [tripId, ids.reduce((sum, id) => sum + kmById.get(id), 0)]),
  );
}

/** @param {any} container @param {{ userId: string, collectionId: string }} trip */
async function deleteRoutesOfTrip(container, { userId, collectionId }) {
  const routes = await db.queryUserItems(container, {
    userId,
    query: IDS_OF_TRIP_QUERY,
    parameters: [{ name: '@collectionId', value: collectionId }],
  });
  await deleteRoutes(container, { userId, ids: routes.map(({ id }) => id) });
}

/**
 * The day routes of one rider's trip; `userId` is the token's, so another rider's are never met.
 *
 * @param {{ userId: string, collectionId: string, collectionsContainer: () => any,
 *   collectionRoutesContainer: () => any, now: () => Date }} trip
 */
function tripRouteStore({
  userId,
  collectionId,
  collectionsContainer,
  collectionRoutesContainer,
  now,
}) {
  const container = collectionRoutesContainer();

  /** @param {string} fingerprint */
  const read = (fingerprint) =>
    db.readItem(container, {
      id: dayRouteId({ collectionId, fingerprint }),
      partitionKey: userId,
    });

  /** @param {string} fingerprint the same route in any other trip of the rider, such as a copy's */
  async function findSame(fingerprint) {
    const [same] = await db.queryUserItems(container, {
      userId,
      query: SAME_ROUTE_QUERY,
      parameters: [{ name: '@fingerprint', value: fingerprint }],
    });
    return same;
  }

  async function idsInUse() {
    const trips = await db.queryUserItems(collectionsContainer(), {
      userId,
      query: TRIPS_QUERY,
      parameters: [{ name: '@kind', value: 'trip' }],
    });
    return new Set(
      trips.flatMap((trip) =>
        dayRoutesOf(trip).map(({ routeId }) =>
          dayRouteId({ collectionId: trip.id, fingerprint: routeId }),
        ),
      ),
    );
  }

  async function countRoutes() {
    const [count] = await db.queryUserItems(container, { userId, query: COUNT_QUERY });
    return count;
  }

  const isFull = async () => (await countRoutes()) >= MAX_ROUTES_PER_USER;

  /**
   * Requests at the same moment each find room before the others store: so the route just stored goes
   * again if they were too many together. Whether it did.
   *
   * @param {string} fingerprint
   */
  async function takeBackOverLimit(fingerprint) {
    if ((await countRoutes()) <= MAX_ROUTES_PER_USER) return false;
    await deleteRoutes(container, { userId, ids: [dayRouteId({ collectionId, fingerprint })] });
    return true;
  }

  /** Deletes the routes no trip names any more, reading every trip; whether one more fits then. */
  async function makeRoom() {
    const before = new Date(now().getTime() - UNUSED_ROUTE_KEPT_MS).toISOString();
    const [used, old] = await Promise.all([
      idsInUse(),
      db.queryUserItems(container, {
        userId,
        query: OLD_IDS_QUERY,
        parameters: [{ name: '@before', value: before }],
      }),
    ]);
    const unused = old.map(({ id }) => id).filter((id) => !used.has(id));
    await deleteRoutes(container, { userId, ids: unused });
    return !(await isFull());
  }

  /**
   * Stores a route for good, unless the trip was deleted while it was made.
   *
   * @param {{ fingerprint: string, route: import('./dayRoute').DayRoute }} made
   * @returns {Promise<object | undefined>} the item, which an earlier request may have stored;
   *   undefined once the trip is gone
   */
  async function store({ fingerprint, route }) {
    const document = newDayRouteDocument({
      userId,
      collectionId,
      fingerprint,
      route,
      createdAt: now(),
    });
    const stored = await db.createItemOrReadExisting(container, {
      document,
      partitionKey: userId,
    });
    const trip = await db.readItem(collectionsContainer(), {
      id: collectionId,
      partitionKey: userId,
    });
    if (trip) return stored ?? document;
    await db.deleteItemIfExists(container, { id: document.id, partitionKey: userId });
    return undefined;
  }

  /** Stores a route in the place of what is there. @param {Parameters<typeof store>[0]} made */
  async function renew(made) {
    const id = dayRouteId({ collectionId, fingerprint: made.fingerprint });
    await db.deleteItemIfExists(container, { id, partitionKey: userId });
    return store(made);
  }

  return { read, findSame, isFull, makeRoom, store, renew, takeBackOverLimit };
}

module.exports = {
  MAX_ROUTES_PER_USER,
  readRouteSummaries,
  readTripDistances,
  deleteRoutesOfTrip,
  tripRouteStore,
};
