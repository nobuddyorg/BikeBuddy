'use strict';

const { loadAllowance, noteAdminSeen, refuseUpload } = require('./riderAllowance');
const { cosmosError } = require('../../test/fakes/cosmosContainer');
const { MEBIBYTE, limitsItem, riderStores } = require('../../test/fakes/riderStores');
const { fixedClock, NOW } = require('../../test/fakes/collaborators');

const FULL = { limitBytes: 5 * 1024 ** 3, uploads: 'full' };
const SMALL = { limitBytes: 250 * MEBIBYTE, uploads: 'small' };
const LIMITS = limitsItem().id;

const quietly = async (work) => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    return await work();
  } finally {
    logged.mockRestore();
  }
};

describe('loadAllowance', () => {
  const allowanceWith = ({ limits, profile = { id: 'u1' } }) => {
    const { users, collaborators } = riderStores({ users: limits });
    const { usersContainer } = collaborators;
    const load = () => loadAllowance({ userId: 'u1', profile, usersContainer, now: fixedClock });
    return { users, load };
  };
  const moreSpaceFor = (id) => [{ id, joinedAt: NOW.toISOString(), moreSpace: true }];

  it.each([
    ['the space limit for a rider', [limitsItem({ riderIds: ['u1'] })], SMALL],
    ['the space limit for a rider missing from the list', [limitsItem()], SMALL],
    [
      'the full space for a rider switched to it',
      [limitsItem({ riders: moreSpaceFor('u1') })],
      FULL,
    ],
    [
      'nothing of what another rider was given',
      [limitsItem({ riders: moreSpaceFor('u2') })],
      SMALL,
    ],
    ['the full space until an admin was seen', [limitsItem({ adminSeen: false })], FULL],
    ['the full space before there are limits', [], FULL],
  ])('is %s', async (_label, limits, expected) => {
    expect(await allowanceWith({ limits }).load()).toEqual(expected);
  });

  it('follows the limit the admin set', async () => {
    const limits = [limitsItem({ spaceLimitBytes: 80 * MEBIBYTE })];

    expect((await allowanceWith({ limits }).load()).limitBytes).toBe(80 * MEBIBYTE);
  });

  it('is what everybody had before for the admin, whatever the limits say', async () => {
    const profile = { id: 'u1', role: 'admin' };
    const { users, load } = allowanceWith({ limits: [limitsItem()], profile });

    expect(await load()).toEqual(FULL);
    expect(users.calls).toEqual([]);
  });

  it('is what everybody had before while the limits cannot be read', async () => {
    const limits = [limitsItem({ riders: 'gone' })];

    expect(await quietly(allowanceWith({ limits }).load)).toEqual(FULL);
  });
});

describe('noteAdminSeen', () => {
  const note = (users) => noteAdminSeen({ usersContainer: () => users, now: fixedClock });

  it('stores it', async () => {
    const { users } = riderStores({ users: [limitsItem({ adminSeen: false })] });

    await note(users);

    expect(users.stored(LIMITS, LIMITS).adminSeen).toBe(true);
  });

  it('keeps no admin out where that fails', async () => {
    const { users } = riderStores({ users: [limitsItem({ adminSeen: false })] });
    users.failOn('replace', { error: cosmosError(503, 'Service unavailable') });

    await expect(quietly(() => note(users))).resolves.toBeUndefined();
  });
});

describe('refuseUpload', () => {
  const REFUSING = { take: () => ({ allowed: false, retryAfterSeconds: 9 }) };

  function setUp({ limits, storedBytes = 0 }) {
    const { collaborators } = riderStores({
      users: [limits],
      tours: [{ id: 't1', userId: 'u1', gpxBytes: storedBytes }],
    });
    const small = { take: vi.fn(() => ({ allowed: true })) };
    const run = (byteLimiters = { full: REFUSING, small }) =>
      refuseUpload({
        ...collaborators,
        userId: 'u1',
        profile: { id: 'u1' },
        adding: { tours: 1, bytes: MEBIBYTE },
        byteLimiters,
        now: fixedClock,
      });
    return { small, run };
  }

  it('carries on within the space, and counts the upload', async () => {
    const { small, run } = setUp({ limits: limitsItem(), storedBytes: 249 * MEBIBYTE });

    expect(await run()).toBeNull();
    expect(small.take).toHaveBeenCalledExactlyOnceWith('u1', {
      nowMs: NOW.getTime(),
      cost: MEBIBYTE,
    });
  });

  it('refuses past the space, and counts nothing', async () => {
    const { small, run } = setUp({ limits: limitsItem(), storedBytes: 249 * MEBIBYTE + 1 });

    expect(await run()).toEqual({ status: 400, jsonBody: { error: 'errors.storageLimit' } });
    expect(small.take).not.toHaveBeenCalled();
  });

  it('refuses past the allowance of the space the rider has', async () => {
    const { small, run } = setUp({ limits: limitsItem({ adminSeen: false }) });

    expect(await run()).toMatchObject({ status: 429, headers: { 'Retry-After': '9' } });
    expect(small.take).not.toHaveBeenCalled();
  });
});
