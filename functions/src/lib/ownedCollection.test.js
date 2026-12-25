'use strict';

const { loadOwnedCollection } = require('./ownedCollection');
const { fakeCollectionsContainer } = require('../../test/fakes/cosmosContainer');
const { signedInAs, signedOut } = require('../../test/fakes/collaborators');
const { collectionDocument } = require('../../test/fixtures/collections');
const { tripDocument } = require('../../test/fixtures/trips');

const COLLECTION = collectionDocument();
const TRIP = tripDocument();
// Stored by a later release, before an instance of this one is replaced.
const JOURNAL = collectionDocument({ id: '77777777-7777-4777-8777-777777777777', kind: 'journal' });
const FOREIGN_COLLECTION = collectionDocument({
  id: '99999999-9999-4999-8999-999999999999',
  userId: 'u2',
});

function setUp({ authenticate = signedInAs('u1') } = {}) {
  const collections = fakeCollectionsContainer([COLLECTION, TRIP, JOURNAL, FOREIGN_COLLECTION]);
  const load = (collectionId) =>
    loadOwnedCollection(
      { params: { collectionId } },
      { authenticate, collectionsContainer: () => collections },
    );
  return { collections, load };
}

describe('loadOwnedCollection', () => {
  it("reads the collection from the token user's partition", async () => {
    const { collections, load } = setUp();

    const { user, collection } = await load(COLLECTION.id);

    expect(user).toEqual({ userId: 'u1' });
    expect(collection).toMatchObject(COLLECTION);
    expect(collections.calls).toEqual([
      { operation: 'read', id: COLLECTION.id, partitionKey: 'u1' },
    ]);
  });

  it('reads a trip as it reads a collection', async () => {
    const { load } = setUp();

    expect((await load(TRIP.id)).collection).toMatchObject(TRIP);
  });

  it.each([
    ["another rider's collection", FOREIGN_COLLECTION.id],
    ['a kind this version does not know', JOURNAL.id],
    ['a collection that does not exist', '88888888-8888-4888-8888-888888888888'],
  ])('answers 404 for %s', async (_title, collectionId) => {
    const { load } = setUp();

    expect(await load(collectionId)).toEqual({
      response: { status: 404, jsonBody: { error: 'errors.collectionNotFound' } },
    });
  });

  it('answers 400 for a malformed id without a read', async () => {
    const { collections, load } = setUp();

    expect(await load('not-a-uuid')).toEqual({
      response: { status: 400, jsonBody: { error: 'errors.invalidId' } },
    });
    expect(collections.calls).toEqual([]);
  });

  it('answers 401 without a read when the caller is not signed in', async () => {
    const { collections, load } = setUp({ authenticate: signedOut });

    expect(await load(COLLECTION.id)).toEqual({
      response: { status: 401, jsonBody: { error: 'errors.unauthorized' } },
    });
    expect(collections.calls).toEqual([]);
  });
});
