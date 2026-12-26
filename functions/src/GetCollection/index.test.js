'use strict';

const { getCollection } = require('./index');
const { MAX_ITEMS_PER_REQUEST } = require('../lib/db');
const { createRateLimiter } = require('../lib/rateLimit');
const {
  fakeCollectionsContainer,
  fakeCollectionRoutesContainer,
  fakeToursContainer,
} = require('../../test/fakes/cosmosContainer');
const { fakeImagesContainer } = require('../../test/fakes/blobContainer');
const {
  signedInAs,
  signedOut,
  fixedClock,
  signedUrlParts,
} = require('../../test/fakes/collaborators');
const {
  TOUR_ID,
  OTHER_TOUR_ID,
  IMAGE_ID,
  COLLECTION_ID,
  collectionDocument,
} = require('../../test/fixtures/collections');
const { DAY_ROUTE, TRIP_BODY, TRIP_ID, tripDocument } = require('../../test/fixtures/trips');
const { newDayRouteDocument } = require('../lib/dayRoute');
const { dayRoutesOf } = require('../lib/routeFingerprint');

const FOREIGN_TOUR_ID = '88888888-8888-4888-8888-888888888888';
const DELETED_TOUR_ID = '99999999-9999-4999-8999-999999999999';
const COLLECTION = collectionDocument({
  tourIds: [OTHER_TOUR_ID, FOREIGN_TOUR_ID, TOUR_ID, DELETED_TOUR_ID],
});
const FOREIGN_COLLECTION = collectionDocument({ id: FOREIGN_TOUR_ID, userId: 'u2' });
const TOURS = [
  {
    id: TOUR_ID,
    userId: 'u1',
    name: 'Stelvio',
    distance: 212.4,
    createdAt: '2026-06-01T08:00:00.000Z',
    heatmapData: [[46.5, 10.4]],
    images: [{ id: IMAGE_ID, blobName: `u2/${TOUR_ID}/${IMAGE_ID}.jpg` }],
  },
  { id: OTHER_TOUR_ID, userId: 'u1', name: 'Gavia', images: [] },
  { id: FOREIGN_TOUR_ID, userId: 'u2', name: 'Not yours', images: [] },
  { id: 'unrelated', userId: 'u1', name: 'In no collection', images: [] },
];
const DAY_ROUTES = dayRoutesOf(TRIP_BODY);
const STORED_ROUTE = newDayRouteDocument({
  userId: 'u1',
  collectionId: TRIP_ID,
  fingerprint: DAY_ROUTES[0].routeId,
  route: DAY_ROUTE,
  createdAt: new Date(0),
});

function setUp({ authenticate = signedInAs('u1'), capacity = 10, trip = tripDocument() } = {}) {
  const collections = fakeCollectionsContainer([COLLECTION, trip, FOREIGN_COLLECTION]);
  const routes = fakeCollectionRoutesContainer([STORED_ROUTE]);
  const tours = fakeToursContainer(TOURS);
  const images = fakeImagesContainer();
  const rateLimiter = createRateLimiter({ capacity, refillIntervalMs: 10_000 });
  const run = (collectionId = COLLECTION_ID) =>
    getCollection(
      { params: { collectionId } },
      {
        authenticate,
        collectionsContainer: () => collections,
        collectionRoutesContainer: () => routes,
        toursContainer: () => tours,
        imagesContainer: async () => images,
        rateLimiter,
        now: fixedClock,
      },
    );
  return { collections, routes, tours, images, run };
}

describe('GET /api/collections/{collectionId}', () => {
  it("answers the collection with its tours in its own order, without deleted and others' ones", async () => {
    const { run } = setUp();

    const { status, jsonBody } = await run();

    expect(status).toBe(200);
    expect(jsonBody.collection).toMatchObject({
      id: COLLECTION_ID,
      revision: 3,
      tourIds: [OTHER_TOUR_ID, TOUR_ID],
    });
    expect(jsonBody.tours.map(({ name }) => name)).toEqual(['Gavia', 'Stelvio']);
    expect(JSON.stringify(jsonBody)).not.toMatch(/Not yours|"userId"|recentSaveIds|heatmapData/);
  });

  it("looks the tours up in the token user's partition only, without their points", async () => {
    const { tours, run } = setUp();

    await run();

    expect(tours.calls).toHaveLength(1);
    const [{ spec, options }] = tours.calls;
    expect(options).toEqual({ partitionKey: 'u1', maxItemCount: MAX_ITEMS_PER_REQUEST });
    expect(spec.query).not.toMatch(/heatmapData|\*/);
  });

  it('links a highlight read-only, named from the token user and never a stored name', async () => {
    const { run } = setUp();

    const [picture] = (await run()).jsonBody.highlights.chosen;

    expect(signedUrlParts(picture.url)).toMatchObject({
      path: `/tour-images/u1/${TOUR_ID}/${IMAGE_ID}.jpg`,
      permissions: 'r',
      expiresOn: '2026-03-01T14:00:00.000Z',
    });
    expect(signedUrlParts(picture.thumbUrl).path).toBe(
      `/tour-images/u1/${TOUR_ID}/${IMAGE_ID}_thumb.jpg`,
    );
  });

  it('answers a trip with the routes of its days, in one read and one query', async () => {
    const { collections, routes, tours, images, run } = setUp();

    const { status, jsonBody } = await run(TRIP_ID);

    const { points, ...figures } = DAY_ROUTE;
    expect(status).toBe(200);
    expect(jsonBody).toStrictEqual({
      collection: {
        id: TRIP_ID,
        ...TRIP_BODY,
        revision: 12,
        createdAt: '2027-01-01T10:00:00.000Z',
        updatedAt: '2027-01-02T10:00:00.000Z',
      },
      dayRoutes: DAY_ROUTES,
      routes: [{ routeId: DAY_ROUTES[0].routeId, ...figures }],
    });
    expect(points).toBeDefined();
    expect(collections.calls).toHaveLength(1);
    expect(routes.calls).toHaveLength(1);
    expect(routes.calls[0].spec.query).not.toMatch(/c\.points|\*/);
    expect([...tours.calls, ...images.calls]).toEqual([]);
  });

  it("names of a trip's rides only the caller's own, asked for by id alone", async () => {
    const [first, ...others] = TRIP_BODY.days;
    const tourIds = [DELETED_TOUR_ID, TOUR_ID, FOREIGN_TOUR_ID];
    const { tours, run } = setUp({
      trip: tripDocument({ days: [{ ...first, tourIds }, ...others] }),
    });

    const { jsonBody } = await run(TRIP_ID);

    expect(jsonBody.collection.days).toEqual([{ ...first, tourIds: [TOUR_ID] }, ...others]);
    expect(tours.calls).toHaveLength(1);
    const [{ spec, options }] = tours.calls;
    expect(options.partitionKey).toBe('u1');
    expect(spec.query).toMatch(/^SELECT c\.id FROM/);
  });

  it('writes nothing: what is gone is forgotten by the next save', async () => {
    const { collections, run } = setUp();

    await run();

    expect(collections.calls.map(({ operation }) => operation)).toEqual(['read']);
    expect(collections.stored(COLLECTION_ID, 'u1').tourIds).toEqual(COLLECTION.tourIds);
  });

  it('answers 429 without reading the tours once the caller has read too often', async () => {
    const { tours, run } = setUp({ capacity: 1 });
    await run();

    expect(await run()).toEqual({
      status: 429,
      headers: { 'Retry-After': '10' },
      jsonBody: { error: 'errors.collectionRateLimited' },
    });
    expect(tours.calls).toHaveLength(1);
  });

  it("answers 404 for another rider's collection", async () => {
    const { tours, run } = setUp();

    expect((await run(FOREIGN_COLLECTION.id)).status).toBe(404);
    expect(tours.calls).toEqual([]);
  });

  it('returns 401 without reading anything when the caller is not signed in', async () => {
    const { collections, tours, run } = setUp({ authenticate: signedOut });

    expect((await run()).status).toBe(401);
    expect([...collections.calls, ...tours.calls]).toEqual([]);
  });
});
