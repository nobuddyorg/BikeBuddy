'use strict';

// Deterministic guards (load-testing.md); emulator RU is nominal, so its bound is coarse.
const { randomUUID } = require('node:crypto');
const { CosmosClient } = require('@azure/cosmos');
const { queryUserItems, MAX_ITEMS_PER_REQUEST } = require('../../src/lib/db');
const { getMapData } = require('../../src/GetMapData/index');
const { getTour } = require('../../src/GetTour/index');
const { getPlans } = require('../../src/GetPlans/index');
const { getCollection } = require('../../src/GetCollection/index');
const { getCollections } = require('../../src/GetCollections/index');
const { calculateDayRoute } = require('../../src/CalculateDayRoute/index');
const { exportData } = require('../../src/ExportData/index');
const { purgeAccountData } = require('../../src/lib/accountPurge');
const { LIMITS_ID } = require('../../src/lib/riderLimits');
const { createHeatmapCache } = require('../../src/lib/heatmapCache');
const { fakeGpxContainer, fakeImagesContainer } = require('../fakes/blobContainer');
const { signedInAs, fixedClock } = require('../fakes/collaborators');
const { riderStores } = require('../fakes/riderStores');
const { jsonRequest } = require('../fakes/jsonRequest');
const { SAMPLE_COLLECTION } = require('./api');
const { TRIP_ID, fullTripBody, largestDayRoute, tripDocument } = require('../fixtures/trips');
const { newDayRouteDocument } = require('../../src/lib/dayRoute');
const { dayRoutesOf } = require('../../src/lib/routeFingerprint');
const { assertEmulatorTargets } = require('./emulatorGuard');

const { cosmosConnectionString } = assertEmulatorTargets();

const USER_ID = `query-cost-${randomUUID()}`;
const TOURS = 150;
// The list query GET /api/v1/tours runs (GetTours/index.js).
const LIST_QUERY =
  'SELECT c.id, c.name, c.description, c.distance, c.createdAt, c.elevationGain, ' +
  'ARRAY_LENGTH(c.images) AS photoCount ' +
  'FROM c WHERE c.userId = @userId ORDER BY c.createdAt DESC';

const requests = [];
const client = new CosmosClient({
  connectionString: cosmosConnectionString,
  plugins: [
    {
      on: 'request',
      plugin: async (context, diagnosticNode, next) => {
        const response = await next(context);
        requests.push({
          operation: context.operationType,
          queryPlan: context.headers?.['x-ms-cosmos-is-query-plan-request'] !== undefined,
          partitionKey: context.headers?.['x-ms-documentdb-partitionkey'],
          maxItemCount: context.headers?.['x-ms-max-item-count'],
          crossPartition: context.headers?.['x-ms-documentdb-query-enablecrosspartition'],
          ru: Number(response.headers?.['x-ms-request-charge'] ?? 0),
        });
        return response;
      },
    },
  ],
});
const database = client.database(process.env.COSMOS_DATABASE ?? 'bikebuddy');
const tours = database.container('tours');
const tracks = database.container('tracks');
const plans = database.container('plans');
const collections = database.container('collections');
const collectionRoutes = database.container('collectionRoutes');
const users = database.container('users');
const seededIds = [];
const COLLECTION_ID = randomUUID();
const PHOTO_ID = randomUUID();
// Four weeks with every list at its limit, and for each day the largest route there can be.
const TRIP = tripDocument({ ...fullTripBody(), userId: USER_ID });
const TRIP_ROUTES = dayRoutesOf(TRIP).map(({ routeId }) =>
  newDayRouteDocument({
    userId: USER_ID,
    collectionId: TRIP_ID,
    fingerprint: routeId,
    route: largestDayRoute(),
    createdAt: fixedClock(),
  }),
);

beforeAll(async () => {
  for (let index = 0; index < TOURS; index++) {
    seededIds.push(randomUUID());
    await tours.items.create({
      id: seededIds[index],
      userId: USER_ID,
      name: `Guard ride ${index}`,
      distance: index,
      createdAt: new Date(Date.UTC(2025, 0, 1 + index)).toISOString(),
      pointCount: 1,
      ...(index === TOURS - 1 && { images: [{ id: PHOTO_ID, width: 1600, height: 900 }] }),
    });
    await tracks.items.create({ id: seededIds[index], userId: USER_ID, heatmapData: [[48, 11]] });
  }
  await collections.items.create({
    ...SAMPLE_COLLECTION,
    id: COLLECTION_ID,
    userId: USER_ID,
    tourIds: seededIds,
    recentSaveIds: [],
    revision: 1,
  });
  await collections.items.create(TRIP);
  for (const route of TRIP_ROUTES) await collectionRoutes.items.create(route);
}, 120_000);

afterAll(async () => {
  for (const container of [tours, tracks, collections, collectionRoutes]) {
    const { resources } = await container.items
      .query(
        {
          query: 'SELECT c.id FROM c WHERE c.userId = @userId',
          parameters: [{ name: '@userId', value: USER_ID }],
        },
        { partitionKey: USER_ID },
      )
      .fetchAll();
    for (const { id } of resources) await container.item(id, USER_ID).delete();
  }
}, 120_000);

describe('hot query guards', () => {
  it('the tour list is a single-partition query in bounded pages', async () => {
    requests.length = 0;
    const result = await queryUserItems(tours, { userId: USER_ID, query: LIST_QUERY });

    expect(result).toHaveLength(TOURS);
    const queries = requests.filter((request) => request.operation === 'query');
    // Every page targets the caller's partition; none asks for a cross-partition fan-out.
    expect(queries.length).toBeGreaterThan(0);
    for (const query of queries) {
      expect(query.partitionKey).toBe(JSON.stringify([USER_ID]));
      expect(query.crossPartition).not.toBe('true');
    }
    // At most ceil(150 / 100) pages; the emulator answers ORDER BY in one, real Cosmos pages it.
    for (const query of queries) expect(query.maxItemCount).toBe(MAX_ITEMS_PER_REQUEST);
    expect(queries.length).toBeLessThanOrEqual(Math.ceil(TOURS / MAX_ITEMS_PER_REQUEST));
    // Nominal on the emulator; a partition fan-out or a scan would multiply it.
    const requestCharge = queries.reduce((total, query) => total + query.ru, 0);
    expect(requestCharge).toBeLessThanOrEqual(10 * queries.length);
  });

  // The handlers run in-process on the recording client, so each guard sees exactly what they send.
  const inPartition = (userId) => JSON.stringify([userId]);
  // The SDK's query-plan request reads no documents; every request that does names the partition.
  const expectOnlyPartition = (recorded, userId) => {
    const dataRequests = recorded.filter((request) => !request.queryPlan);
    expect(dataRequests.length).toBeGreaterThan(0);
    for (const request of dataRequests) {
      expect(request.partitionKey).toBe(inPartition(userId));
      expect(request.crossPartition).not.toBe('true');
    }
  };
  const handlerCollaborators = {
    authenticate: signedInAs(USER_ID),
    toursContainer: () => tours,
    tracksContainer: () => tracks,
    plansContainer: () => plans,
    collectionsContainer: () => collections,
    collectionRoutesContainer: () => collectionRoutes,
    usersContainer: () => users,
    gpxContainer: async () => fakeGpxContainer(),
    imagesContainer: async () => fakeImagesContainer(),
    now: fixedClock,
  };

  // Who may ask at all costs the same for every request, and other specs count it.
  const riderAdmitted = riderStores({ users: [{ id: USER_ID }] }).collaborators;

  it("the map reads only the caller's partition", async () => {
    requests.length = 0;
    const response = await getMapData(
      { query: new URLSearchParams() },
      { ...handlerCollaborators, heatmapCache: createHeatmapCache() },
    );

    expect(response.jsonBody).toHaveLength(TOURS);
    expectOnlyPartition(requests, USER_ID);
  });

  it("a map page (#579) reads only the caller's partition", async () => {
    requests.length = 0;
    const response = await getMapData(
      { query: new URLSearchParams({ limit: '2' }) },
      handlerCollaborators,
    );

    expect(response.jsonBody.items).toHaveLength(2);
    expectOnlyPartition(requests, USER_ID);
  });

  it('the detail view is two point reads, the tour and its track, never a query', async () => {
    requests.length = 0;
    const response = await getTour({ params: { tourId: seededIds[0] } }, handlerCollaborators);

    expect(response.status).toBe(200);
    expect(response.jsonBody.heatmapData).toEqual([[48, 11]]);
    expect(requests.map((request) => request.operation)).toEqual(['read', 'read']);
    expectOnlyPartition(requests, USER_ID);
  });

  it("the plan list reads only the caller's partition, in one query", async () => {
    requests.length = 0;
    const response = await getPlans({}, handlerCollaborators);

    expect(response.jsonBody).toEqual([]);
    expect(requests.filter((request) => !request.queryPlan)).toHaveLength(1);
    expectOnlyPartition(requests, USER_ID);
  });

  it("the collection list reads only the caller's partition, in three queries: lengths of trips and photos in one each", async () => {
    requests.length = 0;
    const response = await getCollections({}, handlerCollaborators);

    expect(response.jsonBody.collections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: COLLECTION_ID,
          tourIds: seededIds,
          coverUrl: expect.stringContaining(`${seededIds.at(-1)}/${PHOTO_ID}_thumb.jpg`),
        }),
        expect.objectContaining({ id: TRIP_ID, dayCount: 28 }),
      ]),
    );
    const queries = requests.filter((request) => !request.queryPlan);
    expect(queries.map(({ operation }) => operation)).toEqual(['query', 'query', 'query']);
    expectOnlyPartition(requests, USER_ID);
  });

  it('a collection is one point read and one query over its tours, in bounded pages', async () => {
    requests.length = 0;
    const response = await getCollection(
      { params: { collectionId: COLLECTION_ID } },
      handlerCollaborators,
    );

    expect(response.jsonBody.collection.tourIds).toEqual(seededIds);
    expect(response.jsonBody.tours).toHaveLength(TOURS);
    const dataRequests = requests.filter((request) => !request.queryPlan);
    expect(dataRequests.filter(({ operation }) => operation === 'read')).toHaveLength(1);
    const queries = dataRequests.filter(({ operation }) => operation === 'query');
    expect(queries.length).toBeLessThanOrEqual(Math.ceil(TOURS / MAX_ITEMS_PER_REQUEST));
    expectOnlyPartition(requests, USER_ID);
  });

  // Without the points: 28 routes with them are 3 MB.
  it('a trip of four weeks is one point read and one query, under 400 kB in all', async () => {
    requests.length = 0;
    const response = await getCollection(
      { params: { collectionId: TRIP_ID } },
      handlerCollaborators,
    );

    expect(response.jsonBody.routes).toHaveLength(28);
    const dataRequests = requests.filter((request) => !request.queryPlan);
    expect(dataRequests.map(({ operation }) => operation)).toEqual(['read', 'query']);
    expectOnlyPartition(requests, USER_ID);
    expect(Buffer.byteLength(JSON.stringify(response.jsonBody))).toBeLessThan(400_000);
  });

  it('the stored route of a day is two point reads, the trip and the route, and no query', async () => {
    requests.length = 0;
    const findRoutes = vi.fn();
    const ask = (body) =>
      calculateDayRoute(
        jsonRequest(async () => body, { params: { collectionId: TRIP_ID } }),
        { ...handlerCollaborators, ...riderAdmitted, routing: { findRoutes } },
      );

    const response = await ask({ dayId: TRIP.days[0].id });

    expect(response.jsonBody.points).toHaveLength(5000);
    expect(requests.map(({ operation }) => operation)).toEqual(['read', 'read']);
    expectOnlyPartition(requests, USER_ID);
    expect(findRoutes).not.toHaveBeenCalled();
  });

  it("the export reads only the caller's partition, and the limits in one point read", async () => {
    requests.length = 0;
    const response = await exportData({ headers: new Headers() }, handlerCollaborators);

    expect(JSON.parse(response.body).tours).toHaveLength(TOURS);
    const ofLimits = ({ partitionKey }) => partitionKey === inPartition(LIMITS_ID);
    expect(requests.filter(ofLimits).map(({ operation }) => operation)).toEqual(['read']);
    expectOnlyPartition(
      requests.filter((request) => !ofLimits(request)),
      USER_ID,
    );
  });

  it("an account purge lists and deletes only in the caller's partition", async () => {
    const purgedUser = `query-cost-purge-${randomUUID()}`;
    await users.items.create({ id: purgedUser, name: 'Purged' });
    for (let index = 0; index < 3; index++) {
      const id = randomUUID();
      await tours.items.create({ id, userId: purgedUser, name: `Purged ${index}` });
      await tracks.items.create({ id, userId: purgedUser, heatmapData: [] });
      await plans.items.create({ id, userId: purgedUser, name: `Purged ${index}` });
      await collections.items.create({ id, userId: purgedUser, name: `Purged ${index}` });
      await collectionRoutes.items.create({ id, userId: purgedUser });
    }
    requests.length = 0;

    await purgeAccountData({ ...handlerCollaborators, userId: purgedUser });

    expect(requests.filter((request) => request.operation === 'delete')).toHaveLength(16);
    // The limits item is the one thing beside it: the rider's place in there is freed.
    const [limits, own] = [
      requests.filter(({ partitionKey }) => partitionKey === inPartition(LIMITS_ID)),
      requests.filter(({ partitionKey }) => partitionKey !== inPartition(LIMITS_ID)),
    ];
    // Written only if the admin's page, which another spec opens, has listed this user meanwhile.
    expect(limits[0].operation).toBe('read');
    expect(['read', 'replace']).toEqual(
      expect.arrayContaining(limits.map(({ operation }) => operation)),
    );
    expectOnlyPartition(own, purgedUser);
  });
});
