'use strict';

const { loadRider } = require('./admittedRider');
const { cosmosError } = require('../../test/fakes/cosmosContainer');
const { limitsItem, riderStores, fullHouse, RIDERS_FULL } = require('../../test/fakes/riderStores');
const { signedInAs, signedOut, fixedClock, NOW } = require('../../test/fakes/collaborators');

const CLAIMS = { userName: 'Ada', userEmail: 'ada@example.com' };
const LIMITS = limitsItem().id;

function setUp({ authenticate = signedInAs('new', CLAIMS), ...documents } = {}) {
  const { users, tours, deletions, collaborators } = riderStores({
    users: [limitsItem()],
    ...documents,
  });
  const load = (as = authenticate) =>
    loadRider({}, { ...collaborators, authenticate: as, now: fixedClock });
  const places = () => users.stored(LIMITS, LIMITS).riders;
  return { users, tours, deletions, load, places };
}

describe('loadRider: a rider', () => {
  const ADA = { id: 'u1', name: 'Ada' };

  // The promise to whoever uses the app already: nothing about the limits can shut them out.
  it.each([
    ['there are none', []],
    ['they cannot be read', [limitsItem({ riders: 'gone' })]],
    ['the list has lost the rider', [limitsItem()]],
    ['every place is taken', fullHouse()],
    ['new riders are paused', [limitsItem({ paused: true })]],
  ])('gets in while %s, by one read of their own document', async (_label, limits) => {
    const { users, load } = setUp({ users: [ADA, ...limits], authenticate: signedInAs('u1') });

    const { response, user, profile } = await load();

    expect(response).toBeUndefined();
    expect(user).toEqual({ userId: 'u1' });
    expect(profile).toMatchObject(ADA);
    expect(users.calls).toEqual([{ operation: 'read', id: 'u1', partitionKey: 'u1' }]);
  });

  describe('from before there were documents, with a tour of their own', () => {
    const tours = [{ id: 't1', userId: 'new' }];

    it('gets a place and a document, past a full and paused list', async () => {
      const [full] = fullHouse();
      const { users, load, places } = setUp({ users: [{ ...full, paused: true }], tours });

      expect((await load()).profile).toMatchObject({ id: 'new', name: 'Ada' });
      expect(users.stored('new', 'new')).toBeDefined();
      expect(places().map(({ id }) => id)).toEqual(['u2', 'new']);
    });

    it('gets the document even while the limits cannot be read', async () => {
      const { users, load } = setUp({ users: [limitsItem({ riders: 'gone' })], tours });
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        expect((await load()).profile.id).toBe('new');
      } finally {
        logged.mockRestore();
      }
      expect(users.stored('new', 'new')).toBeDefined();
    });
  });
});

describe('loadRider: a new rider', () => {
  it('takes a place, then gets a document from the token', async () => {
    const { users, load, places } = setUp();
    let placesAtCreate = [];
    users.beforeNext('create', () => {
      placesAtCreate = places();
    });

    const { profile } = await load();

    const place = { id: 'new', joinedAt: NOW.toISOString(), moreSpace: false };
    expect(placesAtCreate).toEqual([place]);
    expect(places()).toEqual([place]);
    expect(profile).toMatchObject({
      id: 'new',
      name: 'Ada',
      email: 'ada@example.com',
      createdAt: NOW.toISOString(),
    });
    expect(users.stored('new', 'new')).toEqual(profile);
  });

  it.each([
    ['ridersFull', fullHouse()],
    ['ridersPaused', [limitsItem({ paused: true })]],
  ])('gets 403 errors.%s, no place and no document', async (key, limits) => {
    const { users, load, places } = setUp({ users: limits });

    expect(await load()).toEqual({
      response: { status: 403, jsonBody: { error: `errors.${key}` } },
    });
    expect(places()).toEqual(limits[0].riders);
    expect(users.stored('new', 'new')).toBeUndefined();
  });

  it("is not let in by another rider's tours", async () => {
    const { load } = setUp({ users: fullHouse(), tours: [{ id: 't1', userId: 'u2' }] });

    expect(await load()).toEqual({ response: RIDERS_FULL });
  });

  it('shares the last place with nobody', async () => {
    const { users, load, places } = setUp({
      users: [limitsItem({ riderIds: ['u1'], riderLimit: 2 })],
    });

    const outcomes = await Promise.all([load(signedInAs('first')), load(signedInAs('second'))]);

    expect(outcomes.filter(({ response }) => response)).toEqual([{ response: RIDERS_FULL }]);
    expect(places()).toHaveLength(2);
    expect(users.all()).toHaveLength(2);
  });

  it('uses the place again whose document was not created, even once new riders are paused', async () => {
    const { users, load, places } = setUp({ users: [limitsItem({ riderLimit: 1 })] });
    users.failOn('create', { error: cosmosError(503, 'Service unavailable') });
    await expect(load()).rejects.toThrow('Service unavailable');
    users.seed({ ...users.stored(LIMITS, LIMITS), paused: true });

    expect((await load()).profile.id).toBe('new');
    expect(places()).toHaveLength(1);
  });

  it('gets the profile a concurrent first request created', async () => {
    const { users, load } = setUp();
    users.beforeNext('create', () => users.seed({ id: 'new', name: 'Created first' }));

    expect((await load()).profile.name).toBe('Created first');
  });

  it('is not let in on a guess while the limits cannot be read', async () => {
    const { users, load } = setUp({ users: [limitsItem({ riders: 'gone' })] });

    await expect(load()).rejects.toThrow('The stored limits are not readable');
    expect(users.stored('new', 'new')).toBeUndefined();
  });

  it('gets 410 and no place while the deletion of the account is queued', async () => {
    const { load, places } = setUp({
      authenticate: signedInAs('new', { userOid: 'oid-1' }),
      queued: [{ id: 'oid-1', userId: 'new' }],
    });

    expect((await load()).response).toEqual({
      status: 410,
      jsonBody: { error: 'errors.accountDeleted' },
    });
    expect(places()).toEqual([]);
  });

  // A document left behind would make the deletion job refuse the entry for good.
  it('keeps no place and no document when the deletion is queued during the sign-up', async () => {
    const { users, deletions, load, places } = setUp({
      authenticate: signedInAs('new', { userOid: 'oid-1' }),
    });
    users.beforeNext('create', () => deletions.seed({ id: 'oid-1', userId: 'new' }));

    expect(await load()).toEqual({
      response: { status: 410, jsonBody: { error: 'errors.accountDeleted' } },
    });
    expect(users.stored('new', 'new')).toBeUndefined();
    expect(places()).toEqual([]);
  });
});

it('answers 401 without a read when the caller is not signed in', async () => {
  const { users, tours, load } = setUp({ authenticate: signedOut });

  expect((await load()).response.status).toBe(401);
  expect([...users.calls, ...tours.calls]).toEqual([]);
});
