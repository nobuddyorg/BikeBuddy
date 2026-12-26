'use strict';

const { deleteCollection } = require('./index');
const {
  fakeCollectionsContainer,
  fakeCollectionRoutesContainer,
  cosmosError,
} = require('../../test/fakes/cosmosContainer');
const { signedInAs, signedOut } = require('../../test/fakes/collaborators');
const { collectionDocument } = require('../../test/fixtures/collections');
const { TRIP_ID, tripDocument } = require('../../test/fixtures/trips');

const COLLECTION = collectionDocument();
const FOREIGN_COLLECTION = collectionDocument({
  id: '99999999-9999-4999-8999-999999999999',
  userId: 'u2',
});

const ROUTES = [
  { id: `${TRIP_ID}_a`, userId: 'u1', collectionId: TRIP_ID },
  { id: `${COLLECTION.id}_a`, userId: 'u1', collectionId: COLLECTION.id },
];

function setUp({ authenticate = signedInAs('u1'), documents = [COLLECTION] } = {}) {
  const collections = fakeCollectionsContainer([...documents, FOREIGN_COLLECTION]);
  const routes = fakeCollectionRoutesContainer(ROUTES);
  const run = (collectionId = COLLECTION.id) =>
    deleteCollection(
      { params: { collectionId } },
      {
        authenticate,
        collectionsContainer: () => collections,
        collectionRoutesContainer: () => routes,
      },
    );
  return { collections, routes, run };
}

describe('DELETE /api/collections/{collectionId}', () => {
  it("deletes the caller's collection and no other", async () => {
    const { collections, routes, run } = setUp();

    expect(await run()).toEqual({ status: 204 });

    expect(collections.all().map(({ id }) => id)).toEqual([FOREIGN_COLLECTION.id]);
    expect(routes.calls).toEqual([]);
  });

  it('deletes a trip first and then the routes of its days, and no others', async () => {
    const { collections, routes, run } = setUp({ documents: [tripDocument()] });
    routes.beforeNext('query', () => expect(collections.stored(TRIP_ID, 'u1')).toBeUndefined());

    expect(await run(TRIP_ID)).toEqual({ status: 204 });

    expect(routes.all().map(({ id }) => id)).toEqual([`${COLLECTION.id}_a`]);
  });

  it('answers 204 when another request deleted it in between', async () => {
    const { collections, run } = setUp();
    collections.beforeNext('delete', () => collections.item(COLLECTION.id, 'u1').delete());

    expect(await run()).toEqual({ status: 204 });
  });

  it('surfaces a failed delete', async () => {
    const { collections, run } = setUp();
    collections.failOn('delete', { error: cosmosError(503, 'cosmos down') });

    await expect(run()).rejects.toThrow('cosmos down');
  });

  it("answers 404 for another rider's collection and keeps it", async () => {
    const { collections, run } = setUp();

    expect((await run(FOREIGN_COLLECTION.id)).status).toBe(404);
    expect(collections.all()).toHaveLength(2);
  });

  it('returns 401 without deleting anything when the caller is not signed in', async () => {
    const { collections, run } = setUp({ authenticate: signedOut });

    expect((await run()).status).toBe(401);
    expect(collections.calls).toEqual([]);
  });
});
