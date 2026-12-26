'use strict';

const { loadOwnedTrip } = require('./ownedTrip');
const { fakeCollectionsContainer } = require('../../test/fakes/cosmosContainer');
const { signedInAs, signedOut, fixedClock } = require('../../test/fakes/collaborators');
const { riderStores, fullHouse, RIDERS_FULL } = require('../../test/fakes/riderStores');
const { collectionDocument, COLLECTION_ID } = require('../../test/fixtures/collections');
const { TRIP_ID, tripDocument } = require('../../test/fixtures/trips');

const FOREIGN_TRIP_ID = '99999999-9999-4999-8999-999999999999';
const refusal = (status, key) => ({ response: { status, jsonBody: { error: `errors.${key}` } } });

function setUp({ authenticate = signedInAs('u1'), ...riders } = {}) {
  const collections = fakeCollectionsContainer([
    tripDocument(),
    collectionDocument(),
    tripDocument({ id: FOREIGN_TRIP_ID, userId: 'u2' }),
  ]);
  const caller = vi.fn(authenticate);
  const load = (collectionId = TRIP_ID) =>
    loadOwnedTrip(
      { params: { collectionId } },
      {
        ...riderStores(riders).collaborators,
        authenticate: caller,
        collectionsContainer: () => collections,
        now: fixedClock,
      },
    );
  return { collections, caller, load };
}

describe('loadOwnedTrip', () => {
  it("reads the trip from the token user's partition, asking once who they are", async () => {
    const { collections, caller, load } = setUp();

    const { response, userId, trip } = await load();

    expect(response).toBeUndefined();
    expect(userId).toBe('u1');
    expect(trip).toMatchObject(tripDocument());
    expect(caller).toHaveBeenCalledTimes(1);
    expect(collections.calls).toEqual([{ operation: 'read', id: TRIP_ID, partitionKey: 'u1' }]);
  });

  it.each([
    ["another rider's trip", FOREIGN_TRIP_ID, refusal(404, 'collectionNotFound')],
    ['a collection, which has no days', COLLECTION_ID, refusal(404, 'collectionNotFound')],
    ['a malformed id', 'not-a-uuid', refusal(400, 'invalidId')],
  ])('refuses %s', async (_title, id, expected) => {
    expect(await setUp().load(id)).toEqual(expected);
  });

  it('refuses whoever is not signed in or not let in, without reading a trip', async () => {
    const nobody = setUp({ authenticate: signedOut });
    const waiting = setUp({ users: fullHouse() });

    expect(await nobody.load()).toEqual(refusal(401, 'unauthorized'));
    expect(await waiting.load()).toEqual({ response: RIDERS_FULL });
    expect([...nobody.collections.calls, ...waiting.collections.calls]).toEqual([]);
  });
});
