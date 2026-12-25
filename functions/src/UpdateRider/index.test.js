'use strict';

const { updateRider } = require('./index');
const { limitsItem, riderStores } = require('../../test/fakes/riderStores');
const { signedInAs, signedOut, fixedClock } = require('../../test/fakes/collaborators');
const { jsonRequest } = require('../../test/fakes/jsonRequest');

const LIMITS = limitsItem({ riderIds: ['boss', 'u2'] });

function setUp({ authenticate = signedInAs('boss') } = {}) {
  const { users, collaborators } = riderStores({
    users: [{ id: 'boss', role: 'admin' }, { id: 'u2' }, { id: 'unlisted' }, LIMITS],
  });
  const { usersContainer } = collaborators;
  const run = (riderId, body) =>
    updateRider(
      jsonRequest(async () => body, { params: { riderId } }),
      { authenticate, usersContainer, now: fixedClock },
    );
  const switches = () =>
    users.stored(LIMITS.id, LIMITS.id).riders.map(({ id, moreSpace }) => [id, moreSpace]);
  return { users, run, switches };
}

const UNCHANGED = [
  ['boss', false],
  ['u2', false],
];

describe('PATCH /api/v1/admin/riders/{riderId}', () => {
  it('switches more space on and off for that rider alone', async () => {
    const { run, switches } = setUp();

    expect(await run('u2', { moreSpace: true })).toStrictEqual({
      status: 200,
      jsonBody: { id: 'u2', moreSpace: true },
    });
    expect(switches()).toEqual([
      ['boss', false],
      ['u2', true],
    ]);

    expect((await run('u2', { moreSpace: false })).jsonBody.moreSpace).toBe(false);
    expect(switches()).toEqual(UNCHANGED);
  });

  it.each(['nobody', 'unlisted', LIMITS.id])('answers 404 to %s, not on the list', async (id) => {
    const { users, run, switches } = setUp();

    expect(await run(id, { moreSpace: true })).toEqual({
      status: 404,
      jsonBody: { error: 'errors.riderNotFound' },
    });
    expect(switches()).toEqual(UNCHANGED);
    expect(users.calls.map((call) => call.id)).toEqual(['boss', LIMITS.id]);
  });

  it.each([
    ['no switch', {}],
    ['a switch as text', { moreSpace: 'yes' }],
    ['a body that is not JSON', undefined],
  ])('answers 400 to %s', async (_label, body) => {
    const { run, switches } = setUp();

    expect(await run('u2', body)).toEqual({
      status: 400,
      jsonBody: { error: 'errors.limitsInvalid' },
    });
    expect(switches()).toEqual(UNCHANGED);
  });

  it.each([
    ['403 to a rider asking for more space', signedInAs('u2'), 403, 'errors.notAdmin'],
    ['401 without a caller', signedOut, 401, 'errors.unauthorized'],
  ])('answers %s, changing nothing', async (_label, authenticate, status, key) => {
    const { run, switches } = setUp({ authenticate });

    expect(await run('u2', { moreSpace: true })).toEqual({ status, jsonBody: { error: key } });
    expect(switches()).toEqual(UNCHANGED);
  });
});
