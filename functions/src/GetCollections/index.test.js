'use strict';

const { getCollections } = require('./index');
const { MAX_ITEMS_PER_REQUEST } = require('../lib/db');
const { createRateLimiter } = require('../lib/rateLimit');
const { fakeCollectionsContainer } = require('../../test/fakes/cosmosContainer');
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
  collectionDocument,
} = require('../../test/fixtures/collections');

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
const TRIP = collectionDocument({ id: 'c3', kind: 'trip' });
const FOREIGN = collectionDocument({ id: 'c9', userId: 'u2' });

function setUp({
  authenticate = signedInAs('u1'),
  documents = [WITHOUT_COVER, NEWER, TRIP, FOREIGN],
  capacity = 10,
} = {}) {
  const collections = fakeCollectionsContainer(documents);
  const images = fakeImagesContainer();
  const rateLimiter = createRateLimiter({ capacity, refillIntervalMs: 10_000 });
  const run = () =>
    getCollections(
      {},
      {
        authenticate,
        collectionsContainer: () => collections,
        imagesContainer: async () => images,
        rateLimiter,
        now: fixedClock,
      },
    );
  return { collections, images, run };
}

describe('GET /api/collections', () => {
  it("lists the caller's collections, the last saved first, and no kind it does not know", async () => {
    const { run } = setUp();

    expect(cover).toBeDefined();
    expect(await run()).toStrictEqual({
      status: 200,
      jsonBody: {
        collections: [
          {
            id: 'c2',
            kind: 'collection',
            name: 'After work',
            tourCount: 1,
            tourIds: [TOUR_ID],
            coverUrl: expect.any(String),
            updatedAt: '2026-02-01T00:00:00.000Z',
          },
          {
            id: 'c1',
            kind: 'collection',
            name: 'Alps 2026',
            tourCount: 2,
            tourIds: [TOUR_ID, OTHER_TOUR_ID],
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      },
    });
  });

  it("links a cover's thumbnail read-only, under the token user's own prefix", async () => {
    const { run } = setUp();

    const [{ coverUrl }] = (await run()).jsonBody.collections;

    expect(signedUrlParts(coverUrl)).toMatchObject({
      path: `/tour-images/u1/${TOUR_ID}/${IMAGE_ID}_thumb.jpg`,
      permissions: 'r',
      resource: 'b',
      expiresOn: '2026-03-01T14:00:00.000Z',
    });
  });

  it("asks only the token user's partition, and never for the texts and highlights", async () => {
    const { collections, run } = setUp();

    await run();

    expect(collections.calls).toHaveLength(1);
    const [{ spec, options }] = collections.calls;
    expect(options).toEqual({ partitionKey: 'u1', maxItemCount: MAX_ITEMS_PER_REQUEST });
    expect(spec.query).not.toMatch(/texts|highlights|description|\*/);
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
