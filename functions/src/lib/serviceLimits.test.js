'use strict';

const {
  loadLimits,
  changeLimits,
  repairRiders,
  despiteUnreadableLimits,
  freePlace,
} = require('./serviceLimits');
const { LIMITS_ID, withAdminSeen, withRider } = require('./riderLimits');
const { fakeUsersContainer, cosmosError } = require('../../test/fakes/cosmosContainer');
const { limitsItem } = require('../../test/fakes/riderStores');
const { fixedClock, NOW } = require('../../test/fakes/collaborators');

const JOINED = '2026-01-01T00:00:00.000Z';
const ADA = { id: 'u1', name: 'Ada', createdAt: JOINED };
const GRACE = { id: 'u2', name: 'Grace', createdAt: JOINED };
const NEW_PLACE = { id: 'new', joinedAt: NOW.toISOString() };

function setUp(documents) {
  const users = fakeUsersContainer(documents);
  const store = { usersContainer: () => users, now: fixedClock };
  const stored = () => users.stored(LIMITS_ID, LIMITS_ID);
  const operations = () => users.calls.map(({ operation }) => operation);
  return { users, store, stored, operations };
}

describe('loadLimits', () => {
  it('reads the item in one point read, listing nobody', async () => {
    const { users, store } = setUp([ADA, limitsItem({ riderIds: ['u1'] })]);

    expect(await loadLimits(store)).toMatchObject(limitsItem({ riderIds: ['u1'] }));
    expect(users.calls).toEqual([{ operation: 'read', id: LIMITS_ID, partitionKey: LIMITS_ID }]);
  });

  it('creates it on first need with everybody there is', async () => {
    const { store, stored } = setUp([ADA, GRACE]);

    const limits = await loadLimits(store);

    expect(limits).toMatchObject(limitsItem({ riderIds: ['u1', 'u2'], adminSeen: false }));
    expect(stored()).toEqual(limits);
  });

  it('takes the item another request created in the meantime', async () => {
    const { users, store } = setUp([ADA]);
    users.beforeNext('create', () => users.seed(limitsItem({ paused: true })));

    expect((await loadLimits(store)).paused).toBe(true);
  });

  it('fails for an item it cannot read, rather than guess', async () => {
    const { store, operations } = setUp([limitsItem({ riderLimit: 'many' })]);

    await expect(loadLimits(store)).rejects.toThrow('The stored limits are not readable');
    expect(operations()).toEqual(['read']);
  });
});

describe('changeLimits', () => {
  const add = (limits) => withRider(limits, NEW_PLACE);
  const riderIds = (limits) => limits.riders.map(({ id }) => id);

  it('writes the change over the version it was made for', async () => {
    const { store, stored } = setUp([limitsItem({ riderIds: ['u1'] })]);

    const limits = await changeLimits(store, add);

    expect(riderIds(limits)).toEqual(['u1', 'new']);
    expect(stored()).toEqual(limits);
  });

  it('writes nothing where nothing changes', async () => {
    const { store, operations } = setUp([limitsItem()]);

    expect((await changeLimits(store, withAdminSeen)).adminSeen).toBe(true);
    expect(operations()).toEqual(['read']);
  });

  it.each([
    ['changed', (users) => users.seed(limitsItem({ riderIds: ['u2'] })), ['u2', 'new']],
    ['was deleted', (users) => users.item(LIMITS_ID, LIMITS_ID).delete(), ['u1', 'new']],
  ])('makes the change again where the item %s meanwhile', async (_label, meddle, expected) => {
    const { users, store, stored } = setUp([ADA, limitsItem({ riderIds: ['u1'] })]);
    users.beforeNext('replace', () => meddle(users));

    await changeLimits(store, add);

    expect(riderIds(stored())).toEqual(expected);
  });

  it('gives up after as many changes as there can be places got in first', async () => {
    const { users, store, operations } = setUp([limitsItem()]);
    users.failOn('replace', { error: cosmosError(412, 'Precondition failed'), times: 100 });

    await expect(changeLimits(store, add)).rejects.toThrow(
      'The limits changed 100 times while being changed',
    );
    expect(operations().filter((operation) => operation === 'replace')).toHaveLength(100);
  });

  it('surfaces any other failure of the store', async () => {
    const { users, store, operations } = setUp([limitsItem()]);
    users.failOn('replace', { error: cosmosError(503, 'Service unavailable') });

    await expect(changeLimits(store, add)).rejects.toThrow('Service unavailable');
    expect(operations()).toEqual(['read', 'replace']);
  });
});

describe('repairRiders', () => {
  it('brings the list in line and answers it with the people on it', async () => {
    const { store, stored } = setUp([ADA, GRACE, limitsItem({ riderIds: ['u1', 'gone'] })]);

    const { limits, users } = await repairRiders(store);

    expect(limits.riders.map(({ id }) => id)).toEqual(['u1', 'u2']);
    expect(stored()).toEqual(limits);
    expect(users).toEqual(expect.arrayContaining([ADA, GRACE]));
  });

  it('gives no place back to somebody who left while it looked', async () => {
    const { users, store } = setUp([ADA, GRACE, limitsItem({ riderIds: ['u1', 'u2', 'gone'] })]);
    users.beforeNext('replace', async () => {
      await users.item('u2', 'u2').delete();
      users.seed(limitsItem({ riderIds: ['u1', 'gone'] }));
    });

    const { limits } = await repairRiders(store);

    expect(limits.riders.map(({ id }) => id)).toEqual(['u1']);
  });
});

describe('despiteUnreadableLimits', () => {
  it('answers what the work answers', async () => {
    expect(await despiteUnreadableLimits(async () => 'read', 'fallback')).toBe('read');
  });

  it.each([
    ['a store by its code alone', cosmosError(503, 'names a rider: u1'), '503'],
    ['its own failure by its text', new Error('not readable'), 'not readable'],
  ])('answers the fallback and logs %s', async (_label, failure, reason) => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const work = () => Promise.reject(failure);
      expect(await despiteUnreadableLimits(work, 'fallback')).toBe('fallback');
      expect(logged.mock.calls).toEqual([[`limits: carried on without them (${reason})`]]);
    } finally {
      logged.mockRestore();
    }
  });
});

describe('freePlace', () => {
  it('takes the rider off the list', async () => {
    const { users, stored } = setUp([limitsItem({ riderIds: ['u1', 'u2'] })]);

    await freePlace({ usersContainer: () => users, userId: 'u1' });

    expect(stored().riders.map(({ id }) => id)).toEqual(['u2']);
  });

  it('neither creates the limits nor lists anybody where there are none', async () => {
    const { users, operations } = setUp([ADA]);

    await freePlace({ usersContainer: () => users, userId: 'u1' });

    expect(operations()).toEqual(['read']);
  });
});
