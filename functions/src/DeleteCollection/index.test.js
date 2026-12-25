'use strict';

const { deleteCollection } = require('./index');
const { fakeCollectionsContainer, cosmosError } = require('../../test/fakes/cosmosContainer');
const { signedInAs, signedOut } = require('../../test/fakes/collaborators');
const { collectionDocument } = require('../../test/fixtures/collections');

const COLLECTION = collectionDocument();
const FOREIGN_COLLECTION = collectionDocument({
  id: '99999999-9999-4999-8999-999999999999',
  userId: 'u2',
});

function setUp({ authenticate = signedInAs('u1') } = {}) {
  const collections = fakeCollectionsContainer([COLLECTION, FOREIGN_COLLECTION]);
  const run = (collectionId = COLLECTION.id) =>
    deleteCollection(
      { params: { collectionId } },
      { authenticate, collectionsContainer: () => collections },
    );
  return { collections, run };
}

describe('DELETE /api/collections/{collectionId}', () => {
  it("deletes the caller's collection and no other", async () => {
    const { collections, run } = setUp();

    expect(await run()).toEqual({ status: 204 });

    expect(collections.all().map(({ id }) => id)).toEqual([FOREIGN_COLLECTION.id]);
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
