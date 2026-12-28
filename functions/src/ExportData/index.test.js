'use strict';

const zlib = require('node:zlib');
const { exportData } = require('./index');
const { MAX_ITEMS_PER_REQUEST } = require('../lib/db');
const { createRateLimiter } = require('../lib/rateLimit');
const { LIMITS_ID } = require('../lib/riderLimits');
const { createRiderSlots } = require('../lib/riderSlots');
const {
  fakeToursContainer,
  fakeTracksContainer,
  fakePlansContainer,
  fakeCollectionsContainer,
  fakeCollectionRoutesContainer,
  fakeUsersContainer,
} = require('../../test/fakes/cosmosContainer');
const { fakeImagesContainer, fakeGpxContainer } = require('../../test/fakes/blobContainer');
const { signedInAs, signedOut, fixedClock, NOW } = require('../../test/fakes/collaborators');
const { planDocument } = require('../../test/fixtures/plans');
const { collectionDocument } = require('../../test/fixtures/collections');
const { tripDocument } = require('../../test/fixtures/trips');
const { limitsItem } = require('../../test/fakes/riderStores');

const requestAccepting = (acceptEncoding) => ({
  headers: new Headers({ 'Accept-Encoding': acceptEncoding }),
});
const limiterOf = (capacity) => createRateLimiter({ capacity, refillIntervalMs: 600_000 });
const PROFILE = {
  id: 'u1',
  name: 'Ada',
  email: 'ada@example.com',
  createdAt: '2026-01-01T00:00:00.000Z',
  language: 'de',
};
const TOUR = {
  id: 't1',
  userId: 'u1',
  name: 'Alps',
  pointCount: 1,
  gpxFileUrl: 'https://fake.blob/gpx-files/u1/t1.gpx',
  images: [{ id: 'i1', blobName: 'u1/t1/i1.jpg', lat: 48.1, lon: 11.5 }],
};
// The SAS window's end: the close of the hour after the one NOW falls in.
const LINKS_EXPIRE_AT = new Date(NOW.getTime() + 2 * 60 * 60 * 1000).toISOString();
const signedUrlParts = (url) => {
  const parsed = new URL(url);
  return { path: parsed.pathname, ...Object.fromEntries(parsed.searchParams) };
};
const TRACK = {
  id: 't1',
  userId: 'u1',
  schemaVersion: 1,
  heatmapData: [[48.1, 11.5]],
  segmentStarts: [],
};
const OTHER_USERS_TOUR = { id: 't9', userId: 'u2', name: 'Not yours' };
const PLAN = planDocument({ id: 'p1' });
const OTHER_USERS_PLAN = planDocument({ id: 'p9', userId: 'u2', name: 'Not yours' });
// The export holds every kind, whether this version can show it or not.
const COLLECTIONS = [
  collectionDocument({ id: 'c1' }),
  tripDocument({ id: 'c2' }),
  collectionDocument({ id: 'c3', kind: 'journal' }),
];
const COLLECTION_ROUTE = { id: 'c2_a', userId: 'u1', collectionId: 'c2', points: [[48.1, 11.5]] };
const OTHER_USERS_COLLECTION = collectionDocument({ id: 'c9', userId: 'u2' });

function setUp({
  profiles = [PROFILE, { id: 'u2', name: 'Grace' }, limitsItem({ riderIds: ['u1', 'u2'] })],
  authenticate = signedInAs('u1'),
  rateLimiter = limiterOf(10),
} = {}) {
  const users = fakeUsersContainer(profiles);
  const tours = fakeToursContainer([TOUR, OTHER_USERS_TOUR]);
  const tracks = fakeTracksContainer([TRACK, { id: 't9', userId: 'u2', heatmapData: [[1, 1]] }]);
  const plans = fakePlansContainer([PLAN, OTHER_USERS_PLAN]);
  const collections = fakeCollectionsContainer([...COLLECTIONS, OTHER_USERS_COLLECTION]);
  const collectionRoutes = fakeCollectionRoutesContainer([
    COLLECTION_ROUTE,
    { ...COLLECTION_ROUTE, id: 'c9_a', userId: 'u2' },
  ]);
  const gpx = fakeGpxContainer();
  const images = fakeImagesContainer();
  const exportSlots = createRiderSlots(1);
  const run = ({ as = authenticate, acceptEncoding = 'gzip' } = {}) =>
    exportData(requestAccepting(acceptEncoding), {
      authenticate: as,
      usersContainer: () => users,
      toursContainer: () => tours,
      tracksContainer: () => tracks,
      plansContainer: () => plans,
      collectionsContainer: () => collections,
      collectionRoutesContainer: () => collectionRoutes,
      gpxContainer: async () => gpx,
      imagesContainer: async () => images,
      rateLimiter,
      exportSlots,
      now: fixedClock,
    });
  return { users, tours, tracks, plans, collections, collectionRoutes, gpx, images, run };
}

describe('GET /api/me/export', () => {
  it("exports the caller's profile, plans, collections, day routes and every tour with links to its files, as a JSON download", async () => {
    const { run } = setUp();

    const response = await run();

    expect(response.status).toBe(200);
    expect(response.headers['Content-Disposition']).toBe(
      'attachment; filename="bikebuddy-export.json"',
    );
    expect(response.jsonBody).toStrictEqual({
      exportedAt: NOW.toISOString(),
      linksExpireAt: LINKS_EXPIRE_AT,
      user: PROFILE,
      place: { joinedAt: '2026-01-01T00:00:00.000Z', moreSpace: false },
      tours: [
        {
          id: 't1',
          userId: 'u1',
          name: 'Alps',
          pointCount: 1,
          heatmapData: [[48.1, 11.5]],
          segmentStarts: [],
          gpxFileUrl: expect.any(String),
          images: [{ id: 'i1', lat: 48.1, lon: 11.5, url: expect.any(String) }],
        },
      ],
      plans: [PLAN],
      collections: COLLECTIONS,
      collectionRoutes: [COLLECTION_ROUTE],
    });
  });

  it('says whether the caller has more space, and nothing of the other riders', async () => {
    const riders = [
      { id: 'u1', joinedAt: '2026-01-01T00:00:00.000Z', moreSpace: true },
      { id: 'u2', joinedAt: '2026-02-02T00:00:00.000Z', moreSpace: false },
    ];
    const { run } = setUp({ profiles: [PROFILE, limitsItem({ riders })] });

    const { jsonBody } = await run();

    expect(jsonBody.place).toStrictEqual({
      joinedAt: '2026-01-01T00:00:00.000Z',
      moreSpace: true,
    });
    expect(JSON.stringify(jsonBody)).not.toContain('2026-02-02');
  });

  it.each([
    ['holds nobody by that id', limitsItem({ riderIds: ['u2'] })],
    ['cannot be read', limitsItem({ paused: 'yes' })],
    ['does not exist yet', { id: 'u3' }],
  ])('exports the rest when the list of riders %s', async (_label, limits) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { run } = setUp({ profiles: [PROFILE, limits] });

    const { status, jsonBody } = await run();

    expect(status).toBe(200);
    expect(jsonBody.place).toBeNull();
    expect(jsonBody.user).toEqual(PROFILE);
  });

  it('links the GPX file and each photo read-only for an hour, the GPX named after the tour (#540)', async () => {
    const { run } = setUp();

    const [tour] = (await run()).jsonBody.tours;

    expect(signedUrlParts(tour.gpxFileUrl)).toStrictEqual({
      path: '/gpx-files/u1/t1.gpx',
      sp: 'r',
      sr: 'b',
      se: LINKS_EXPIRE_AT,
      rscd: 'attachment; filename="Alps.gpx"',
    });
    expect(signedUrlParts(tour.images[0].url)).toStrictEqual({
      path: '/tour-images/u1/t1/i1.jpg',
      sp: 'r',
      sr: 'b',
      se: LINKS_EXPIRE_AT,
    });
  });

  it('links the own picture of a collection as well', async () => {
    const { collections, run } = setUp();
    const operations = [{ op: 'set', path: '/ownCoverId', value: 'c1' }];
    await collections.item('c2', 'u1').patch(operations);

    const exported = (await run()).jsonBody.collections;

    expect(exported.map(({ ownCoverUrl }) => ownCoverUrl && signedUrlParts(ownCoverUrl))).toEqual([
      undefined,
      { path: '/tour-images/u1/covers/c1.jpg', sp: 'r', sr: 'b', se: LINKS_EXPIRE_AT },
      undefined,
    ]);
  });

  it('names the blobs from the token user, never from the stored references', async () => {
    const tampered = {
      ...TOUR,
      gpxFileUrl: 'https://fake.blob/gpx-files/u2/t9.gpx',
      images: [{ id: 'i1', blobName: 'u2/t9/i9.jpg' }],
    };
    const tours = fakeToursContainer([tampered]);
    const gpx = fakeGpxContainer();
    const images = fakeImagesContainer();

    const response = await exportData(requestAccepting('gzip'), {
      authenticate: signedInAs('u1'),
      usersContainer: () => fakeUsersContainer([]),
      toursContainer: () => tours,
      tracksContainer: () => fakeTracksContainer([TRACK]),
      plansContainer: () => fakePlansContainer(),
      collectionsContainer: () => fakeCollectionsContainer(),
      collectionRoutesContainer: () => fakeCollectionRoutesContainer(),
      gpxContainer: async () => gpx,
      imagesContainer: async () => images,
      rateLimiter: limiterOf(1),
      exportSlots: createRiderSlots(1),
      now: fixedClock,
    });

    expect([...gpx.calls, ...images.calls]).toEqual([
      { operation: 'sign', blobName: 'u1/t1.gpx' },
      { operation: 'sign', blobName: 'u1/t1/i1.jpg' },
    ]);
    expect(JSON.stringify(response.jsonBody)).not.toContain('u2/');
  });

  it('signs nothing for a tour stored without a GPX file or photos', async () => {
    const tours = fakeToursContainer([{ id: 't3', userId: 'u1', name: 'Seeded' }]);
    const gpx = fakeGpxContainer();
    const images = fakeImagesContainer();

    const response = await exportData(requestAccepting('gzip'), {
      authenticate: signedInAs('u1'),
      usersContainer: () => fakeUsersContainer([]),
      toursContainer: () => tours,
      tracksContainer: () => fakeTracksContainer(),
      plansContainer: () => fakePlansContainer(),
      collectionsContainer: () => fakeCollectionsContainer(),
      collectionRoutesContainer: () => fakeCollectionRoutesContainer(),
      gpxContainer: async () => gpx,
      imagesContainer: async () => images,
      rateLimiter: limiterOf(1),
      exportSlots: createRiderSlots(1),
      now: fixedClock,
    });

    expect(response.jsonBody.tours).toStrictEqual([
      { id: 't3', userId: 'u1', name: 'Seeded', heatmapData: [], segmentStarts: [], images: [] },
    ]);
    expect([...gpx.calls, ...images.calls]).toEqual([]);
  });

  it('exports the points a tour from before #615 still holds itself', async () => {
    const { tours, run } = setUp();
    tours.seed({ id: 't2', userId: 'u1', name: 'Old', heatmapData: [[47, 10]], images: [] });

    const { tours: exported } = (await run()).jsonBody;

    expect(exported.find((tour) => tour.id === 't2').heatmapData).toEqual([[47, 10]]);
  });

  it('leaves out the system properties Cosmos adds to every document', async () => {
    const { run } = setUp();

    const { user, tours, plans, collections, collectionRoutes } = (await run()).jsonBody;

    for (const document of [user, ...tours, ...plans, ...collections, ...collectionRoutes]) {
      for (const key of ['_rid', '_self', '_etag', '_attachments', '_ts']) {
        expect(document).not.toHaveProperty(key);
      }
    }
  });

  it("reads only the token user's profile, the limits and the user's partition", async () => {
    const { users, run, ...stores } = setUp();

    await run();

    expect(users.calls).toEqual([
      { operation: 'read', id: 'u1', partitionKey: 'u1' },
      { operation: 'read', id: LIMITS_ID, partitionKey: LIMITS_ID },
    ]);
    const { tours, tracks, plans, collections, collectionRoutes } = stores;
    const queried = [tours, tracks, plans, collections, collectionRoutes];
    for (const { options } of queried.flatMap(({ calls }) => calls)) {
      expect(options).toEqual({ partitionKey: 'u1', maxItemCount: MAX_ITEMS_PER_REQUEST });
    }
  });

  it("never includes another user's data", async () => {
    const { run } = setUp({ authenticate: signedInAs('u2') });

    const { user, tours, plans, collections, collectionRoutes } = (await run()).jsonBody;

    expect(user).toEqual({ id: 'u2', name: 'Grace' });
    expect(tours.map((tour) => tour.id)).toEqual(['t9']);
    expect(plans.map((plan) => plan.id)).toEqual(['p9']);
    expect(collections.map(({ id }) => id)).toEqual(['c9']);
    expect(collectionRoutes.map(({ id }) => id)).toEqual(['c9_a']);
  });

  it('exports user: null when the profile does not exist yet', async () => {
    const { run } = setUp({ profiles: [] });

    const response = await run();

    expect(response.status).toBe(200);
    expect(response.jsonBody.user).toBeNull();
  });

  it('returns 401 without reading anything when the caller is not signed in', async () => {
    const { run, ...stores } = setUp({ authenticate: signedOut });

    const response = await run();

    expect(response.status).toBe(401);
    expect(Object.values(stores).flatMap(({ calls }) => calls)).toEqual([]);
  });

  it('returns 429 over the rate limit of the rider alone, reading nothing', async () => {
    const { users, tours, run } = setUp({ rateLimiter: limiterOf(1) });
    await run();
    const readsBefore = [users.calls.length, tours.calls.length];

    expect(await run()).toEqual({
      status: 429,
      headers: { 'Retry-After': '600' },
      jsonBody: { error: 'errors.exportRateLimited' },
    });
    expect([users.calls.length, tours.calls.length]).toEqual(readsBefore);
    expect((await run({ as: signedInAs('u2') })).status).toBe(200);
  });

  // One export of a full account holds about 100 MB: a few at once can end the instance.
  it('refuses a second export while one of the same rider runs, off the rate limit', async () => {
    const { run } = setUp({ rateLimiter: limiterOf(3) });

    const [first, second, other] = await Promise.all([run(), run(), run({ as: signedInAs('u2') })]);

    expect(second).toEqual({
      status: 429,
      headers: { 'Retry-After': '30' },
      jsonBody: { error: 'errors.exportRateLimited' },
    });
    expect([first.status, other.status]).toEqual([200, 200]);
    const later = [await run(), await run(), await run()];
    expect(later.map(({ status }) => status)).toEqual([200, 200, 429]);
  });

  // The slot is free again once the answer is there, so its body must be built by then.
  it.each([
    ['gzip', zlib.gunzipSync],
    ['identity', (body) => body],
  ])('answers a large account with a finished %s body', async (acceptEncoding, decode) => {
    const { tours, run } = setUp();
    tours.seed({ id: 't2', userId: 'u1', heatmapData: Array(5000).fill([47, 10]), images: [] });

    const response = await run({ acceptEncoding });

    expect(response).not.toHaveProperty('jsonBody');
    expect(JSON.parse(decode(response.body)).tours[1].heatmapData).toHaveLength(5000);
  });
});
