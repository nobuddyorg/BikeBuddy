'use strict';

const { getCollections } = require('./index');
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
  OTHER_IMAGE_ID,
  PLAN_ID,
  collectionDocument,
} = require('../../test/fixtures/collections');
const { newDayRouteDocument } = require('../lib/dayRoute');
const { dayRoutesOf } = require('../lib/routeFingerprint');
const { DAY_ROUTE, TRIP_BODY, tripDocument } = require('../../test/fixtures/trips');

const { cover, ...WITHOUT_COVER } = collectionDocument({
  id: 'c1',
  updatedAt: '2026-01-01T00:00:00.000Z',
});
const NEWER = collectionDocument({
  id: 'c2',
  name: 'After work',
  tourIds: [TOUR_ID],
  cover: { tourId: TOUR_ID, imageId: IMAGE_ID },
  updatedAt: '2026-02-01T00:00:00.000Z',
});
const TRIP = tripDocument({ id: 'c3', updatedAt: '2026-03-01T00:00:00.000Z' });
const JOURNAL = collectionDocument({ id: 'c4', kind: 'journal' });
const FOREIGN = collectionDocument({ id: 'c9', userId: 'u2' });

const routesOf = ({ userId = 'u1', dayRoutes = dayRoutesOf(TRIP_BODY) } = {}) =>
  dayRoutes.map(({ routeId }, index) =>
    newDayRouteDocument({
      userId,
      collectionId: 'c3',
      fingerprint: routeId,
      route: { ...DAY_ROUTE, distanceKm: 100.1 + index },
      createdAt: new Date(0),
    }),
  );

const rideWith = (id, userId, ...imageIds) => ({
  ...{ id, userId },
  images: imageIds.map((imageId) => ({ id: imageId })),
});

function setUp({
  authenticate = signedInAs('u1'),
  documents = [WITHOUT_COVER, NEWER, TRIP, JOURNAL, FOREIGN],
  capacity = 10,
  dayRoutes = routesOf(),
  tours = [rideWith(TOUR_ID, 'u1', IMAGE_ID)],
} = {}) {
  const rides = fakeToursContainer(tours);
  const routes = fakeCollectionRoutesContainer(dayRoutes);
  const collections = fakeCollectionsContainer(documents);
  const images = fakeImagesContainer();
  const rateLimiter = createRateLimiter({ capacity, refillIntervalMs: 10_000 });
  const run = () =>
    getCollections(
      {},
      {
        authenticate,
        collectionsContainer: () => collections,
        collectionRoutesContainer: () => routes,
        toursContainer: () => rides,
        imagesContainer: async () => images,
        rateLimiter,
        now: fixedClock,
      },
    );
  return { collections, routes, rides, images, run };
}

const asHighlight = ({ id: imageId }) => ({ tourId: TOUR_ID, imageId });

describe('GET /api/collections', () => {
  it("lists the caller's collections and trips, the last saved first, and no kind it does not know", async () => {
    const { run } = setUp();

    expect(cover).toBeDefined();
    expect(await run()).toStrictEqual({
      status: 200,
      jsonBody: {
        collections: [
          {
            id: 'c3',
            kind: 'trip',
            name: 'Vosges and Black Forest',
            startDate: '2027-06-03',
            dayCount: 6,
            ridesByDay: [[], [], [], [], []],
            distanceKm: 510.5,
            places: expect.arrayContaining(['Triberg', 'Hotel on the Canal']),
            tourCount: 0,
            tourIds: [],
            updatedAt: '2026-03-01T00:00:00.000Z',
          },
          {
            id: 'c2',
            kind: 'collection',
            name: 'After work',
            tourCount: 1,
            tourIds: [TOUR_ID],
            planIds: [PLAN_ID],
            coverUrl: expect.any(String),
            updatedAt: '2026-02-01T00:00:00.000Z',
          },
          {
            id: 'c1',
            kind: 'collection',
            name: 'Alps 2026',
            tourCount: 2,
            tourIds: [TOUR_ID, OTHER_TOUR_ID],
            planIds: [PLAN_ID],
            coverUrl: expect.any(String),
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      },
    });
  });

  it('names the rides of a trip, day by day', async () => {
    const [first, second, ...others] = tripDocument().days;
    const ridden = tripDocument({
      days: [
        { ...first, tourIds: [OTHER_TOUR_ID] },
        second,
        { ...others[0], tourIds: [TOUR_ID] },
        ...others.slice(1),
      ],
    });
    const { run } = setUp({ documents: [ridden] });

    expect((await run()).jsonBody.collections[0]).toMatchObject({
      tourCount: 2,
      tourIds: [OTHER_TOUR_ID, TOUR_ID],
    });
  });

  it('shows a photo of its rides for a trip', async () => {
    const [first, ...others] = tripDocument().days;
    const { run } = setUp({
      documents: [tripDocument({ days: [{ ...first, tourIds: [TOUR_ID] }, ...others] })],
      tours: [rideWith(TOUR_ID, 'u1', IMAGE_ID)],
    });

    const [{ coverUrl }] = (await run()).jsonBody.collections;

    expect(signedUrlParts(coverUrl).path).toBe(`/tour-images/u1/${TOUR_ID}/${IMAGE_ID}_thumb.jpg`);
  });

  it('says nothing of the length of a trip whose routes are not all there', async () => {
    const [, ...allButOne] = routesOf();
    const elsewhere = routesOf({ userId: 'u2' });
    const { routes, run } = setUp({ documents: [TRIP], dayRoutes: [...allButOne, ...elsewhere] });

    expect((await run()).jsonBody.collections[0]).not.toHaveProperty('distanceKm');
    const [{ spec, options }] = routes.calls;
    expect(options.partitionKey).toBe('u1');
    expect(spec.query).not.toMatch(/points|\*/);
  });

  it('looks for no route where there is no day to ride', async () => {
    const [, , restDay] = tripDocument().days;
    const resting = tripDocument({ days: [{ ...restDay, end: { kind: 'start' } }] });
    const { routes, run } = setUp({ documents: [WITHOUT_COVER, resting] });

    const [trip] = (await run()).jsonBody.collections;

    expect(trip.ridesByDay).toEqual([]);
    expect(trip).not.toHaveProperty('distanceKm');
    expect(routes.calls).toEqual([]);
  });

  it('lists a trip without a date, too', async () => {
    const { startDate, ...undated } = tripDocument();
    const { run } = setUp({ documents: [undated] });

    expect(startDate).toBeDefined();
    expect((await run()).jsonBody.collections[0]).not.toHaveProperty('startDate');
  });

  it("links a cover's thumbnail read-only, under the token user's own prefix", async () => {
    const { run } = setUp();

    const [, { coverUrl }] = (await run()).jsonBody.collections;

    expect(signedUrlParts(coverUrl)).toMatchObject({
      path: `/tour-images/u1/${TOUR_ID}/${IMAGE_ID}_thumb.jpg`,
      permissions: 'r',
      resource: 'b',
      expiresOn: '2026-03-01T14:00:00.000Z',
    });
  });

  it("shows the rider's own picture before any photo, of a planned trip as well", async () => {
    const { run } = setUp({
      documents: [NEWER, TRIP].map((document, index) => ({ ...document, ownCoverId: `c${index}` })),
    });

    const { collections } = (await run()).jsonBody;

    expect(collections.map(({ coverUrl }) => signedUrlParts(coverUrl).path).sort()).toEqual([
      '/tour-images/u1/covers/c0_thumb.jpg',
      '/tour-images/u1/covers/c1_thumb.jpg',
    ]);
  });

  describe('without a chosen cover', () => {
    const pathOf = ({ jsonBody }) => {
      const [{ coverUrl }] = jsonBody.collections;
      return coverUrl && signedUrlParts(coverUrl).path;
    };

    it.each([
      ['a favourite', [{ tourId: TOUR_ID, imageId: OTHER_IMAGE_ID }], OTHER_IMAGE_ID],
      ['else the one it suggests', [], IMAGE_ID],
    ])('shows %s, as the open collection does', async (_title, highlights, imageId) => {
      const { run } = setUp({
        documents: [{ ...WITHOUT_COVER, highlights, dismissedImages: [] }],
        tours: [rideWith(TOUR_ID, 'u1', IMAGE_ID, OTHER_IMAGE_ID)],
      });

      expect(pathOf(await run())).toBe(`/tour-images/u1/${TOUR_ID}/${imageId}_thumb.jpg`);
    });

    it("never shows another rider's, though the collection names their ride", async () => {
      const { rides, run } = setUp({
        documents: [WITHOUT_COVER],
        tours: [rideWith(TOUR_ID, 'u2', IMAGE_ID)],
      });

      expect(pathOf(await run())).toBeUndefined();
      expect(rides.calls.map(({ options }) => options.partitionKey)).toEqual(['u1']);
    });

    it('takes the sharpest wide one', async () => {
      const facts = { width: 1200, height: 800, takenAt: '2026-01-01T10:00:00', lat: 48, lon: 8 };
      const images = [
        { id: IMAGE_ID, ...facts, sharpness: 1, look: '0000000000000000' },
        { id: OTHER_IMAGE_ID, ...facts, sharpness: 2, look: 'ffffffffffffffff' },
      ];
      const { run } = setUp({
        documents: [{ ...WITHOUT_COVER, highlights: images.map(asHighlight) }],
        tours: [{ id: TOUR_ID, userId: 'u1', images }],
      });

      expect(pathOf(await run())).toContain(OTHER_IMAGE_ID);
    });

    it('reads the rides of all collections at once, in one page, and none for trips nobody has ridden', async () => {
      const { rides, run } = setUp({
        documents: [NEWER, { ...WITHOUT_COVER, id: 'c5' }, WITHOUT_COVER, TRIP],
      });
      await run();

      expect(rides.calls).toHaveLength(1);
      const [{ spec, options }] = rides.calls;
      expect(options.maxItemCount).toBe(1000);
      expect(spec.query).not.toContain('*');
      expect(spec.parameters).toContainEqual({ name: '@tourIds', value: [TOUR_ID, OTHER_TOUR_ID] });

      const onlyTrips = setUp({ documents: [TRIP] });
      await onlyTrips.run();
      expect(onlyTrips.rides.calls).toEqual([]);
    });
  });

  it("asks only the token user's partition, and never for the texts", async () => {
    const { collections, run } = setUp();

    await run();

    expect(collections.calls).toHaveLength(1);
    const [{ spec, options }] = collections.calls;
    expect(options).toEqual({ partitionKey: 'u1', maxItemCount: MAX_ITEMS_PER_REQUEST });
    expect(spec.query).not.toMatch(/texts|description|ideas|\*/);
  });

  it('answers an empty list for a rider without collections, touching no photo', async () => {
    const { images, run } = setUp({ documents: [FOREIGN] });

    expect((await run()).jsonBody).toEqual({ collections: [] });
    expect(images.calls).toEqual([]);
  });

  it('answers 429 without reading any once the caller has read too often', async () => {
    const { collections, run } = setUp({ capacity: 1 });
    await run();

    expect(await run()).toEqual({
      status: 429,
      headers: { 'Retry-After': '10' },
      jsonBody: { error: 'errors.collectionRateLimited' },
    });
    expect(collections.calls).toHaveLength(1);
  });

  it('returns 401 without reading anything when the caller is not signed in', async () => {
    const { collections, run } = setUp({ authenticate: signedOut });

    expect((await run()).status).toBe(401);
    expect(collections.calls).toEqual([]);
  });
});
