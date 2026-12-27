'use strict';

const { deleteAccount } = require('./index');
const { MAX_ITEMS_PER_REQUEST } = require('../lib/db');
const {
  fakeToursContainer,
  fakeTracksContainer,
  fakePlansContainer,
  fakeCollectionsContainer,
  fakeCollectionRoutesContainer,
  fakeUsersContainer,
  cosmosError,
} = require('../../test/fakes/cosmosContainer');
const { limitsItem } = require('../../test/fakes/riderStores');
const { fakeImagesContainer, fakeGpxContainer } = require('../../test/fakes/blobContainer');
const { signedInAs, signedOut, fixedClock, NOW } = require('../../test/fakes/collaborators');

const tourOf = (userId, id) => ({ id, userId, name: `${userId} ${id}` });
// u1x shares u1's leading characters, so a prefix without the slash would reach it.
const USERS = [
  { id: 'u1', name: 'Ada' },
  { id: 'u2', name: 'Grace' },
  { id: 'u1x', name: 'Lin' },
];
const TOURS = [tourOf('u1', 't1'), tourOf('u1', 't2'), tourOf('u2', 't3'), tourOf('u1x', 't4')];
// t9's tour is gone already: a track a failed delete left behind is purged too.
const TRACKS = [...TOURS, tourOf('u1', 't9')].map(({ id, userId }) => ({ id, userId }));
const PLANS = [tourOf('u1', 'p1'), tourOf('u1', 'p2'), tourOf('u2', 'p3'), tourOf('u1x', 'p4')];
const COLLECTIONS = [tourOf('u1', 'c1'), tourOf('u2', 'c2'), tourOf('u1x', 'c3')];
const ROUTES = [tourOf('u1', 'c1_r1'), tourOf('u2', 'c2_r1'), tourOf('u1x', 'c3_r1')];
const GPX_BLOBS = ['u1/t1.gpx', 'u1/t2.gpx', 'u2/t3.gpx', 'u1x/t4.gpx'];
const IMAGE_BLOBS = ['u1/t1/p.jpg', 'u1/t1/p_thumb.jpg', 'u2/t3/q.jpg', 'u1x/t4/r.jpg'];

function setUp({ authenticate = signedInAs('u1'), limits = [] } = {}) {
  const users = fakeUsersContainer([...USERS, ...limits]);
  const tours = fakeToursContainer(TOURS);
  const tracks = fakeTracksContainer(TRACKS);
  const plans = fakePlansContainer(PLANS);
  const collections = fakeCollectionsContainer(COLLECTIONS);
  const routes = fakeCollectionRoutesContainer(ROUTES);
  const deletions = fakeUsersContainer();
  const gpx = fakeGpxContainer(GPX_BLOBS);
  const images = fakeImagesContainer(IMAGE_BLOBS);
  const run = () =>
    deleteAccount(
      {},
      {
        authenticate,
        usersContainer: () => users,
        toursContainer: () => tours,
        tracksContainer: () => tracks,
        plansContainer: () => plans,
        collectionsContainer: () => collections,
        collectionRoutesContainer: () => routes,
        deletionsContainer: () => deletions,
        gpxContainer: async () => gpx,
        imagesContainer: async () => images,
        now: fixedClock,
      },
    );
  return { users, tours, tracks, plans, collections, routes, deletions, gpx, images, run };
}

describe('DELETE /api/account', () => {
  it('deletes every document and blob of the caller and returns 204', async () => {
    const { users, tours, tracks, plans, collections, routes, gpx, images, run } = setUp();

    const response = await run();

    expect(response.status).toBe(204);
    expect(users.stored('u1', 'u1')).toBeUndefined();
    expect(tours.all().filter((tour) => tour.userId === 'u1')).toEqual([]);
    expect(tracks.all().filter((track) => track.userId === 'u1')).toEqual([]);
    expect(plans.all().filter((plan) => plan.userId === 'u1')).toEqual([]);
    expect(collections.all().filter(({ userId }) => userId === 'u1')).toEqual([]);
    expect(routes.all().filter(({ userId }) => userId === 'u1')).toEqual([]);
    expect(gpx.names().filter((name) => name.startsWith('u1/'))).toEqual([]);
    expect(images.names().filter((name) => name.startsWith('u1/'))).toEqual([]);
  });

  it("leaves every other user's documents and blobs alone, even under a similar prefix", async () => {
    const { users, tours, tracks, plans, collections, routes, gpx, images, run } = setUp();

    await run();

    expect(users.all().map((user) => user.id)).toEqual(['u2', 'u1x']);
    expect(tours.all().map((tour) => tour.id)).toEqual(['t3', 't4']);
    expect(tracks.all().map((track) => track.id)).toEqual(['t3', 't4']);
    expect(plans.all().map((plan) => plan.id)).toEqual(['p3', 'p4']);
    expect(collections.all().map(({ id }) => id)).toEqual(['c2', 'c3']);
    expect(routes.all().map(({ id }) => id)).toEqual(['c2_r1', 'c3_r1']);
    expect(gpx.names()).toEqual(['u1x/t4.gpx', 'u2/t3.gpx']);
    expect(images.names()).toEqual(['u1x/t4/r.jpg', 'u2/t3/q.jpg']);
  });

  it("lists the documents from the token user's partition only", async () => {
    const { tours, plans, collections, routes, run } = setUp();

    await run();

    for (const container of [tours, plans, collections, routes]) {
      const [query] = container.calls.filter((call) => call.operation === 'query');
      expect(query.options).toEqual({ partitionKey: 'u1', maxItemCount: MAX_ITEMS_PER_REQUEST });
      const deletes = container.calls.filter((call) => call.operation === 'delete');
      expect(new Set(deletes.map((call) => call.partitionKey))).toEqual(new Set(['u1']));
    }
  });

  it('deletes a large account at most ten documents at once', async () => {
    const { tours, run } = setUp();
    const load = { inFlight: 0, peak: 0 };
    for (let index = 0; index < 30; index += 1) {
      tours.seed(tourOf('u1', `bulk-${index}`));
      tours.beforeNext('delete', async () => {
        load.inFlight += 1;
        load.peak = Math.max(load.peak, load.inFlight);
        await new Promise((resolve) => setTimeout(resolve, 1));
        load.inFlight -= 1;
      });
    }

    await run();

    expect(tours.all().filter((tour) => tour.userId === 'u1')).toEqual([]);
    expect(load.peak).toBe(10);
  });

  it('deletes every document before any blob', async () => {
    const { users, gpx, images, run } = setUp();
    let blobsWhenUserDeleted = [];
    users.beforeNext('delete', () => {
      blobsWhenUserDeleted = [...gpx.names(), ...images.names()];
    });

    await run();

    expect(blobsWhenUserDeleted).toEqual(expect.arrayContaining([...GPX_BLOBS, ...IMAGE_BLOBS]));
  });

  it('deletes no blob when a document delete fails', async () => {
    const { tours, gpx, images, run } = setUp();
    tours.failOn('delete', { error: cosmosError(503, 'cosmos down') });

    await expect(run()).rejects.toThrow('Some documents of the account were not deleted');

    expect(gpx.names()).toEqual([...GPX_BLOBS].sort());
    expect(images.names()).toEqual([...IMAGE_BLOBS].sort());
  });

  // Without the user document the deletion job accepts the entry and purges the rest.
  it('deletes the user document and all it could list when one listing fails, but no blob', async () => {
    const { users, tours, tracks, plans, collections, gpx, run } = setUp();
    const throttled = cosmosError(429, 'too many requests');
    tours.failOn('query', { error: throttled });

    await expect(run()).rejects.toMatchObject({
      message: 'Some documents of the account were not deleted',
      errors: [throttled],
    });

    expect(users.stored('u1', 'u1')).toBeUndefined();
    for (const container of [tracks, plans, collections])
      expect(container.all().filter(({ userId }) => userId === 'u1')).toEqual([]);
    expect(tours.all()).toHaveLength(TOURS.length);
    expect(gpx.names()).toEqual([...GPX_BLOBS].sort());
  });

  it('surfaces a blob delete failure after trying every blob', async () => {
    const { gpx, images, run } = setUp();
    gpx.failOn('delete', { error: new Error('storage down'), blobName: 'u1/t1.gpx' });

    await expect(run()).rejects.toThrow(
      'The documents of the account are gone, but some of its blobs were not deleted',
    );

    expect(gpx.names()).toEqual(['u1/t1.gpx', 'u1x/t4.gpx', 'u2/t3.gpx']);
    expect(images.names()).toEqual(['u1x/t4/r.jpg', 'u2/t3/q.jpg']);
  });

  it('succeeds when called again, with nothing left to delete', async () => {
    const { run } = setUp();

    await run();
    const second = await run();

    expect(second.status).toBe(204);
  });

  it('queues the Entra object id for the out-of-band deletion job', async () => {
    const { deletions, run } = setUp({ authenticate: signedInAs('u1', { userOid: 'oid-1' }) });

    await run();

    expect(deletions.all()).toEqual([
      expect.objectContaining({ id: 'oid-1', userId: 'u1', requestedAt: NOW.toISOString() }),
    ]);
  });

  it('queues the deletion before deleting any data', async () => {
    const { deletions, tours, run } = setUp({
      authenticate: signedInAs('u1', { userOid: 'oid-1' }),
    });
    tours.failOn('query', { error: cosmosError(503, 'cosmos down') });

    await expect(run()).rejects.toThrow('Some documents of the account were not deleted');

    expect(deletions.all().map((queued) => queued.id)).toEqual(['oid-1']);
  });

  it('queues nothing for a caller without an Entra object id (dev bypass)', async () => {
    const { deletions, run } = setUp();

    await run();

    expect(deletions.all()).toEqual([]);
  });

  describe('the place among the riders', () => {
    const PLACES = limitsItem({ riderIds: ['u1', 'u2'] });
    const placesIn = (users) => users.stored(PLACES.id, PLACES.id).riders.map(({ id }) => id);

    it('is free again once everything else is gone, and stays so when repeated', async () => {
      const { users, gpx, run } = setUp({ limits: [PLACES] });
      let blobsWhenFreed = [];
      users.beforeNext('replace', () => {
        blobsWhenFreed = gpx.names();
      });

      await run();
      expect(placesIn(users)).toEqual(['u2']);
      expect(blobsWhenFreed).toEqual(['u1x/t4.gpx', 'u2/t3.gpx']);

      expect((await run()).status).toBe(204);
      expect(placesIn(users)).toEqual(['u2']);
    });

    // Refused for want of a place, a person can still have the sign-in account deleted.
    it('need not exist: whoever was refused one is queued all the same', async () => {
      const { deletions, run } = setUp({
        authenticate: signedInAs('stranger', { userOid: 'oid-9' }),
        limits: [limitsItem({ riderIds: ['u1'], riderLimit: 1, paused: true })],
      });

      expect((await run()).status).toBe(204);
      expect(deletions.all().map(({ id }) => id)).toEqual(['oid-9']);
    });

    it('never holds a deletion up, and the log names nobody', async () => {
      const { users, gpx, run } = setUp({ limits: [{ ...PLACES, riders: 'u1' }] });
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        expect((await run()).status).toBe(204);
        expect(logged.mock.calls).toEqual([
          ['limits: carried on without them (The stored limits are not readable)'],
        ]);
      } finally {
        logged.mockRestore();
      }
      expect(users.stored('u1', 'u1')).toBeUndefined();
      expect(gpx.names()).not.toContain('u1/t1.gpx');
    });
  });

  it('returns 401 without reading or deleting anything when the caller is not signed in', async () => {
    const { users, tours, plans, collections, routes, deletions, gpx, images, run } = setUp({
      authenticate: signedOut,
    });

    const response = await run();

    expect(response.status).toBe(401);
    expect([
      ...users.calls,
      ...tours.calls,
      ...plans.calls,
      ...collections.calls,
      ...routes.calls,
      ...deletions.calls,
      ...gpx.calls,
      ...images.calls,
    ]).toEqual([]);
  });
});
