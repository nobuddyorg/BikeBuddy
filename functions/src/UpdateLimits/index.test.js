'use strict';

const { updateLimits } = require('./index');
const { revisionOf } = require('../lib/riderLimits');
const { MEBIBYTE, limitsItem, riderStores } = require('../../test/fakes/riderStores');
const { signedInAs, signedOut, fixedClock } = require('../../test/fakes/collaborators');
const { jsonRequest } = require('../../test/fakes/jsonRequest');

const LIMITS = limitsItem({ riderIds: ['boss', 'u2'] });
const REVISION = revisionOf(LIMITS);

function setUp({ authenticate = signedInAs('boss') } = {}) {
  const { users, collaborators } = riderStores({
    users: [{ id: 'boss', role: 'admin' }, { id: 'u2' }, LIMITS],
  });
  const { usersContainer } = collaborators;
  const run = (body) =>
    updateLimits(
      jsonRequest(async () => body),
      { authenticate, usersContainer, now: fixedClock },
    );
  const stored = () => users.stored(LIMITS.id, LIMITS.id);
  return { users, run, stored };
}

describe('PATCH /api/v1/admin/limits', () => {
  it.each([
    ['the riders, below those there are', { riderLimit: 1 }],
    ['the space', { spaceLimitBytes: 60 * MEBIBYTE }],
    ['the pause', { paused: true }],
    ['all at once', { riderLimit: 30, spaceLimitBytes: 50 * MEBIBYTE, paused: true }],
  ])('changes %s and nothing else, removing nobody', async (_label, change) => {
    const { run, stored } = setUp();

    const response = await run({ ...change, revision: REVISION });

    expect(stored()).toMatchObject({ ...LIMITS, ...change });
    expect(response).toStrictEqual({
      status: 200,
      jsonBody: {
        riderLimit: LIMITS.riderLimit,
        spaceLimitBytes: LIMITS.spaceLimitBytes,
        paused: false,
        ...change,
        revision: revisionOf(stored()),
      },
    });
  });

  it('answers 409 to a change made for older limits, storing nothing of it', async () => {
    const { run, stored } = setUp();
    await run({ riderLimit: 30, revision: REVISION });

    const response = await run({ riderLimit: 40, paused: false, revision: REVISION });

    expect(response).toEqual({ status: 409, jsonBody: { error: 'errors.limitsChanged' } });
    expect(stored().riderLimit).toBe(30);
  });

  it('answers the same to a change sent again after its answer got lost', async () => {
    const { run } = setUp();
    const change = { riderLimit: 30, revision: REVISION };

    expect(await run(change)).toEqual(await run(change));
  });

  it('is not made stale by a rider who joins meanwhile', async () => {
    const { users, run, stored } = setUp();
    const joined = limitsItem({ riderIds: ['boss', 'u2', 'u3'] });
    users.beforeNext('replace', () => users.seed(joined));

    expect((await run({ paused: true, revision: REVISION })).status).toBe(200);
    expect(stored()).toMatchObject({ ...joined, paused: true });
  });

  it.each([
    ['a limit out of bounds', { riderLimit: 1000, revision: REVISION }],
    ['nothing to change', { revision: REVISION }],
    ['no revision', { paused: true }],
    ['a body that is not JSON', undefined],
  ])('answers 400 to %s, storing nothing', async (_label, body) => {
    const { run, stored } = setUp();

    expect(await run(body)).toEqual({ status: 400, jsonBody: { error: 'errors.limitsInvalid' } });
    expect(stored()).toMatchObject(LIMITS);
  });

  it.each([
    ['403 to any other rider', signedInAs('u2'), 403, 'errors.notAdmin'],
    ['401 without a caller', signedOut, 401, 'errors.unauthorized'],
  ])('answers %s, storing nothing', async (_label, authenticate, status, key) => {
    const { run, stored } = setUp({ authenticate });

    expect(await run({ paused: true, revision: REVISION })).toEqual({
      status,
      jsonBody: { error: key },
    });
    expect(stored().paused).toBe(false);
  });
});
