'use strict';

const { loadAdmin } = require('./loadAdmin');
const { fakeUsersContainer } = require('../../test/fakes/cosmosContainer');
const { signedInAs, signedOut } = require('../../test/fakes/collaborators');

const NOT_ADMIN = { response: { status: 403, jsonBody: { error: 'errors.notAdmin' } } };

function setUp({ user, authenticate = signedInAs('u1') } = {}) {
  const users = fakeUsersContainer([{ id: 'u2', role: 'admin' }, ...(user ? [user] : [])]);
  const load = () => loadAdmin({}, { authenticate, usersContainer: () => users });
  return { users, load };
}

describe('loadAdmin', () => {
  it("lets the caller through whose own document says 'admin'", async () => {
    const { users, load } = setUp({ user: { id: 'u1', role: 'admin' } });

    expect(await load()).toEqual({ user: { userId: 'u1' } });
    expect(users.calls).toEqual([{ operation: 'read', id: 'u1', partitionKey: 'u1' }]);
  });

  it.each([
    ['a rider', { id: 'u1' }],
    ['another role', { id: 'u1', role: 'Admin' }],
    ['a role that is no text', { id: 'u1', role: ['admin'] }],
    ['somebody without a document', undefined],
  ])('answers 403 to %s', async (_label, user) => {
    expect(await setUp({ user }).load()).toEqual(NOT_ADMIN);
  });

  it('believes no claim of the token', async () => {
    const authenticate = signedInAs('u1', { role: 'admin', roles: ['admin'] });

    expect(await setUp({ user: { id: 'u1' }, authenticate }).load()).toEqual(NOT_ADMIN);
  });

  it('looks again on every request, so a role taken away is gone at once', async () => {
    const { users, load } = setUp({ user: { id: 'u1', role: 'admin' } });
    await load();
    users.seed({ id: 'u1' });

    expect(await load()).toEqual(NOT_ADMIN);
  });

  it('answers 401 without a read when the caller is not signed in', async () => {
    const { users, load } = setUp({ authenticate: signedOut });

    expect(await load()).toEqual({
      response: { status: 401, jsonBody: { error: 'errors.unauthorized' } },
    });
    expect(users.calls).toEqual([]);
  });
});
