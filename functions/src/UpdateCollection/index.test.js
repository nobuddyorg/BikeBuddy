'use strict';

const { updateCollection } = require('./index');
const { createRateLimiter } = require('../lib/rateLimit');
const { fakeCollectionsContainer, cosmosError } = require('../../test/fakes/cosmosContainer');
const { signedInAs, signedOut, fixedClock, NOW } = require('../../test/fakes/collaborators');
const { jsonRequest } = require('../../test/fakes/jsonRequest');
const {
  COLLECTION_BODY,
  COLLECTION_ID,
  SAVE_ID,
  collectionDocument,
} = require('../../test/fixtures/collections');
const { TRIP_BODY, tripDocument } = require('../../test/fixtures/trips');
const { dayRoutesOf } = require('../lib/routeFingerprint');

const FOREIGN_COLLECTION = collectionDocument({
  id: '99999999-9999-4999-8999-999999999999',
  userId: 'u2',
});
const CHANGED = { ...COLLECTION_BODY, name: 'Dolomites' };
const SAVE = { saveId: SAVE_ID, revision: 3, collection: CHANGED };
const OTHER_SAVE_ID = '88888888-8888-4888-8888-888888888888';

function setUp({
  authenticate = signedInAs('u1'),
  capacity = 10,
  collection = collectionDocument(),
} = {}) {
  const collections = fakeCollectionsContainer([collection, FOREIGN_COLLECTION]);
  const rateLimiter = createRateLimiter({ capacity, refillIntervalMs: 12_000 });
  const run = ({ collectionId = COLLECTION_ID, readBody = async () => SAVE } = {}) =>
    updateCollection(jsonRequest(readBody, { params: { collectionId } }), {
      authenticate,
      collectionsContainer: () => collections,
      rateLimiter,
      now: fixedClock,
    });
  const written = () => collections.calls.filter(({ operation }) => operation === 'replace');
  return { collections, run, written };
}
const CHANGED_ELSEWHERE = { status: 409, jsonBody: { error: 'errors.collectionChanged' } };

describe('PUT /api/collections/{collectionId}', () => {
  it('replaces the collection and answers its new revision', async () => {
    const { collections, run } = setUp();

    expect(await run()).toStrictEqual({
      status: 200,
      jsonBody: { id: COLLECTION_ID, revision: 4, updatedAt: NOW.toISOString() },
    });
    expect(collections.stored(COLLECTION_ID, 'u1')).toStrictEqual({
      ...collectionDocument({
        name: 'Dolomites',
        recentSaveIds: [SAVE_ID],
        revision: 4,
        updatedAt: NOW.toISOString(),
      }),
      _etag: expect.any(String),
      _ts: expect.any(Number),
    });
  });

  it('replaces a trip and names the route each of its days is to have', async () => {
    const trip = { ...TRIP_BODY, startDate: undefined, days: TRIP_BODY.days.slice(0, 2) };
    const { collections, run } = setUp({
      collection: tripDocument({ id: COLLECTION_ID, revision: 3 }),
    });

    expect(await run({ readBody: async () => ({ ...SAVE, collection: trip }) })).toStrictEqual({
      status: 200,
      jsonBody: {
        id: COLLECTION_ID,
        revision: 4,
        updatedAt: NOW.toISOString(),
        dayRoutes: dayRoutesOf(trip),
      },
    });
    expect(collections.stored(COLLECTION_ID, 'u1').startDate).toBeUndefined();
  });

  it.each([
    ['a trip as a collection', tripDocument({ id: COLLECTION_ID, revision: 3 }), CHANGED],
    ['a collection as a trip', collectionDocument(), TRIP_BODY],
  ])('answers 400 to saving %s, and writes nothing', async (_title, stored, collection) => {
    const { run, written } = setUp({ collection: stored });

    expect(await run({ readBody: async () => ({ ...SAVE, collection }) })).toEqual({
      status: 400,
      jsonBody: { error: 'errors.collectionInvalid' },
    });
    expect(written()).toEqual([]);
  });

  it('refuses more tours of an app from before planned routes than these leave room for', async () => {
    const uuids = (first) =>
      Array.from({ length: 101 }, (_, index) =>
        first.replace(/.{3}$/, String(index).padStart(3, '0')),
      );
    const planIds = uuids('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    const { run, written } = setUp({ collection: collectionDocument({ planIds }) });
    const saving = (tourIds) => {
      const fromBefore = { ...CHANGED, tourIds, planIds: undefined, itemOrder: undefined };
      return run({ readBody: async () => ({ ...SAVE, collection: fromBefore }) });
    };
    const tourIds = uuids('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

    expect(await saving(tourIds.slice(1))).toStrictEqual({
      status: 400,
      jsonBody: { error: 'errors.collectionInvalid' },
    });
    expect(written()).toEqual([]);
    expect((await saving(tourIds.slice(2))).status).toBe(200);
  });

  it('answers a save sent again with the current state, and writes nothing', async () => {
    const { run, written } = setUp();
    await run();
    await run({
      readBody: async () => ({ ...SAVE, saveId: OTHER_SAVE_ID, revision: 4 }),
    });

    expect(await run()).toStrictEqual({
      status: 200,
      jsonBody: { id: COLLECTION_ID, revision: 5, updatedAt: NOW.toISOString() },
    });
    expect(written()).toHaveLength(2);
  });

  it('answers 409 when the collection was saved since it was read, and writes nothing', async () => {
    const { run, written } = setUp({ collection: collectionDocument({ revision: 4 }) });

    expect(await run()).toEqual(CHANGED_ELSEWHERE);
    expect(written()).toEqual([]);
  });

  it('answers 409 when another save lands between the read and the write', async () => {
    const { collections, run } = setUp();
    collections.beforeNext('replace', () =>
      collections.seed(collectionDocument({ name: 'Saved elsewhere', revision: 4 })),
    );

    expect(await run()).toEqual(CHANGED_ELSEWHERE);
    expect(collections.stored(COLLECTION_ID, 'u1').name).toBe('Saved elsewhere');
  });

  it('answers a save sent twice at once with what the other one stored', async () => {
    const { collections, run, written } = setUp();
    collections.beforeNext('replace', async () => {
      expect((await run()).status).toBe(200);
    });

    expect(await run()).toStrictEqual({
      status: 200,
      jsonBody: { id: COLLECTION_ID, revision: 4, updatedAt: NOW.toISOString() },
    });
    expect(written()).toHaveLength(2);
    expect(collections.stored(COLLECTION_ID, 'u1')).toMatchObject({
      recentSaveIds: [SAVE_ID],
      revision: 4,
    });
  });

  it('answers 404 when the collection is deleted between the read and the write', async () => {
    const { collections, run } = setUp();
    collections.beforeNext('replace', () => collections.item(COLLECTION_ID, 'u1').delete());

    expect(await run()).toEqual({
      status: 404,
      jsonBody: { error: 'errors.collectionNotFound' },
    });
    expect(collections.stored(COLLECTION_ID, 'u1')).toBeUndefined();
  });

  it('surfaces any other failure to write', async () => {
    const { collections, run } = setUp();
    collections.failOn('replace', { error: cosmosError(503, 'cosmos down') });

    await expect(run()).rejects.toThrow('cosmos down');
  });

  it.each([
    ['that is not JSON', async () => undefined],
    ['without the revision it changes', async () => ({ ...SAVE, revision: undefined })],
    ['that names an owner', async () => ({ ...SAVE, collection: { ...CHANGED, userId: 'u2' } })],
  ])('answers 400 for a body %s and writes nothing', async (_title, readBody) => {
    const { run, written } = setUp();

    expect(await run({ readBody })).toEqual({
      status: 400,
      jsonBody: { error: 'errors.collectionInvalid' },
    });
    expect(written()).toEqual([]);
  });

  it('answers 429 before reading the body once the caller has saved too often', async () => {
    const { run } = setUp({ capacity: 1 });
    await run();
    const readBody = vi.fn();

    expect(await run({ readBody })).toEqual({
      status: 429,
      headers: { 'Retry-After': '12' },
      jsonBody: { error: 'errors.collectionRateLimited' },
    });
    expect(readBody).not.toHaveBeenCalled();
  });

  it("answers 404 for another rider's collection and leaves it as it was", async () => {
    const { collections, run, written } = setUp();

    expect((await run({ collectionId: FOREIGN_COLLECTION.id })).status).toBe(404);
    expect(written()).toEqual([]);
    expect(collections.stored(FOREIGN_COLLECTION.id, 'u2')).toMatchObject(FOREIGN_COLLECTION);
  });

  it('returns 401 without reading anything when the caller is not signed in', async () => {
    const { collections, run } = setUp({ authenticate: signedOut });

    expect((await run()).status).toBe(401);
    expect(collections.calls).toEqual([]);
  });
});
