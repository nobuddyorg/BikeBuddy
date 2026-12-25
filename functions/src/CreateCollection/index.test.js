'use strict';

const { createCollection } = require('./index');
const { MAX_COLLECTIONS_PER_USER } = require('../lib/collection');
const { createRateLimiter } = require('../lib/rateLimit');
const { fakeCollectionsContainer } = require('../../test/fakes/cosmosContainer');
const { riderStores, fullHouse, RIDERS_FULL } = require('../../test/fakes/riderStores');
const { signedInAs, signedOut, fixedClock, NOW } = require('../../test/fakes/collaborators');
const { jsonRequest } = require('../../test/fakes/jsonRequest');
const {
  COLLECTION_BODY,
  COLLECTION_ID,
  collectionDocument,
} = require('../../test/fixtures/collections');
const { TRIP_BODY, TRIP_ID, tripDocument } = require('../../test/fixtures/trips');
const { dayRoutesOf } = require('../lib/routeFingerprint');

const NEW_COLLECTION = { ...COLLECTION_BODY, id: COLLECTION_ID };
const CREATED = { revision: 1, createdAt: NOW.toISOString(), updatedAt: NOW.toISOString() };

function setUp({
  authenticate = signedInAs('u1'),
  documents = [],
  users,
  deletions = [],
  capacity = 10,
} = {}) {
  const collections = fakeCollectionsContainer(documents);
  const { collaborators } = riderStores({ users, queued: deletions });
  const rateLimiter = createRateLimiter({ capacity, refillIntervalMs: 12_000 });
  const run = (readBody = async () => NEW_COLLECTION) =>
    createCollection(jsonRequest(readBody), {
      ...collaborators,
      authenticate,
      collectionsContainer: () => collections,
      rateLimiter,
      now: fixedClock,
    });
  return { collections, run };
}
const newOnes = (count) =>
  Array.from({ length: count }, (_, index) => ({
    ...COLLECTION_BODY,
    id: `33333333-0000-4000-8000-${String(index).padStart(12, '0')}`,
  }));
const documentsOf = (userId, count) =>
  Array.from({ length: count }, (_, index) =>
    collectionDocument({
      id: `${userId}-${index}`,
      userId,
      kind: index % 2 ? 'trip' : 'collection',
    }),
  );

describe('POST /api/collections', () => {
  it('stores the collection for the caller and answers 201 with its first revision', async () => {
    const { collections, run } = setUp();

    expect(await run()).toStrictEqual({
      status: 201,
      headers: { Location: `/api/v1/collections/${COLLECTION_ID}` },
      jsonBody: { id: COLLECTION_ID, revision: 1, updatedAt: NOW.toISOString() },
    });
    expect(collections.stored(COLLECTION_ID, 'u1')).toStrictEqual({
      ...collectionDocument(CREATED),
      _etag: expect.any(String),
      _ts: expect.any(Number),
    });
  });

  it('stores a trip and names the route each of its days is to have', async () => {
    const { collections, run } = setUp();

    const { status, jsonBody } = await run(async () => ({ ...TRIP_BODY, id: TRIP_ID }));

    expect(status).toBe(201);
    expect(jsonBody.dayRoutes).toEqual(dayRoutesOf(TRIP_BODY));
    expect(collections.stored(TRIP_ID, 'u1')).toMatchObject(tripDocument(CREATED));
  });

  it('answers a repeated request with what is stored, and leaves that as it is', async () => {
    const stored = collectionDocument({ revision: 4, name: 'Changed since' });
    const { collections, run } = setUp({ documents: [stored] });

    expect(await run()).toStrictEqual({
      status: 201,
      headers: { Location: `/api/v1/collections/${COLLECTION_ID}` },
      jsonBody: { id: COLLECTION_ID, revision: 4, updatedAt: stored.updatedAt },
    });
    expect(collections.all()).toHaveLength(1);
    expect(collections.stored(COLLECTION_ID, 'u1')).toMatchObject(stored);
  });

  it('answers 404 to a repeated request when the collection is deleted just then', async () => {
    const { collections, run } = setUp({ documents: [collectionDocument()] });
    collections.beforeNext('read', () => collections.item(COLLECTION_ID, 'u1').delete());

    expect(await run()).toEqual({
      status: 404,
      jsonBody: { error: 'errors.collectionNotFound' },
    });
    expect(collections.all()).toEqual([]);
  });

  it("never meets another rider's collection of the same id", async () => {
    const theirs = collectionDocument({ userId: 'u2', name: 'Theirs', revision: 9 });
    const { collections, run } = setUp({ documents: [theirs] });

    expect((await run()).jsonBody.revision).toBe(1);

    expect(collections.stored(COLLECTION_ID, 'u2').name).toBe('Theirs');
    expect(collections.stored(COLLECTION_ID, 'u1').name).toBe('Alps 2026');
  });

  it('surfaces a failure of the store', async () => {
    const { collections, run } = setUp();
    const outage = Object.assign(new Error('unavailable'), { code: 503 });
    collections.failOn('create', { error: outage });

    await expect(run()).rejects.toBe(outage);
  });

  it.each([
    ['that is not JSON', async () => undefined],
    ['without a name', async () => ({ ...NEW_COLLECTION, name: '' })],
    ['without an id', async () => COLLECTION_BODY],
    ['that names an owner', async () => ({ ...NEW_COLLECTION, userId: 'u2' })],
  ])('answers 400 for a body %s and stores nothing', async (_title, readBody) => {
    const { collections, run } = setUp();

    expect(await run(readBody)).toEqual({
      status: 400,
      jsonBody: { error: 'errors.collectionInvalid' },
    });
    expect(collections.calls).toEqual([]);
  });

  it('stores the hundredth of all kinds together and refuses the next', async () => {
    const roomForOne = setUp({ documents: documentsOf('u1', MAX_COLLECTIONS_PER_USER - 1) });
    const full = setUp({ documents: documentsOf('u1', MAX_COLLECTIONS_PER_USER) });

    expect(MAX_COLLECTIONS_PER_USER).toBe(100);
    expect((await roomForOne.run()).status).toBe(201);
    expect(await full.run()).toEqual({
      status: 409,
      jsonBody: { error: 'errors.collectionLimit' },
    });
    expect(full.collections.all()).toHaveLength(MAX_COLLECTIONS_PER_USER);
  });

  it('answers the repeated request for the hundredth, not that there is no room', async () => {
    const { run } = setUp({
      documents: [...documentsOf('u1', MAX_COLLECTIONS_PER_USER - 1), collectionDocument()],
    });

    expect((await run()).status).toBe(201);
  });

  it('keeps none over the limit of what is sent at the same moment', async () => {
    const { collections, run } = setUp({
      documents: documentsOf('u1', MAX_COLLECTIONS_PER_USER - 1),
    });

    const answers = await Promise.all(newOnes(5).map((body) => run(async () => body)));

    const refused = answers.filter(({ status }) => status === 409);
    expect(refused.length).toBeGreaterThanOrEqual(4);
    expect(refused[0].jsonBody).toEqual({ error: 'errors.collectionLimit' });
    expect(collections.all()).toHaveLength(MAX_COLLECTIONS_PER_USER + 4 - refused.length);
  });

  it('keeps what an earlier request stored, however many came in the meantime', async () => {
    const { collections, run } = setUp({
      documents: [...documentsOf('u1', MAX_COLLECTIONS_PER_USER - 2), collectionDocument()],
    });
    collections.beforeNext('create', () =>
      documentsOf('u1', 102).slice(98).forEach(collections.seed),
    );

    expect((await run()).status).toBe(201);
    expect(collections.stored(COLLECTION_ID, 'u1')).toBeDefined();
  });

  it('only counts what is stored, whose ids would cost the reading of it all', async () => {
    const { collections, run } = setUp({ documents: documentsOf('u1', 3) });

    await run();

    const queries = collections.calls.filter(({ operation }) => operation === 'query');
    expect(queries.length).toBeGreaterThan(0);
    for (const { spec } of queries) expect(spec.query).toMatch(/^SELECT VALUE COUNT\(1\) /);
  });

  it("does not count another rider's", async () => {
    const { run } = setUp({ documents: documentsOf('u2', MAX_COLLECTIONS_PER_USER) });

    expect((await run()).status).toBe(201);
  });

  it('answers 429 before reading the body once the caller has saved too often', async () => {
    const { run } = setUp({ capacity: 1 });
    await run();
    const readBody = vi.fn();

    expect(await run(readBody)).toEqual({
      status: 429,
      headers: { 'Retry-After': '12' },
      jsonBody: { error: 'errors.collectionRateLimited' },
    });
    expect(readBody).not.toHaveBeenCalled();
  });

  it('answers 410 while the deletion of the account is queued', async () => {
    const { collections, run } = setUp({
      authenticate: signedInAs('u1', { userOid: 'oid-1' }),
      deletions: [{ id: 'oid-1', userId: 'u1' }],
    });

    expect(await run()).toEqual({ status: 410, jsonBody: { error: 'errors.accountDeleted' } });
    expect(collections.calls).toEqual([]);
  });

  it('returns 401 without storing anything when the caller is not signed in', async () => {
    const { collections, run } = setUp({ authenticate: signedOut });

    expect((await run()).status).toBe(401);
    expect(collections.calls).toEqual([]);
  });

  it('answers 403 to a new rider while every place is taken, storing nothing', async () => {
    const { collections, run } = setUp({ users: fullHouse() });

    expect(await run()).toEqual(RIDERS_FULL);
    expect(collections.calls).toEqual([]);
  });
});
