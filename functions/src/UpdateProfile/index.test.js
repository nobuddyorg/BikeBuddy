'use strict';

const { updateProfile } = require('./index');
const { cosmosError } = require('../../test/fakes/cosmosContainer');
const { riderStores, fullHouse, RIDERS_FULL } = require('../../test/fakes/riderStores');
const { USER_SCHEMA_VERSION } = require('../lib/schemaVersion');
const { signedInAs, signedOut, fixedClock, NOW } = require('../../test/fakes/collaborators');
const { jsonRequest } = require('../../test/fakes/jsonRequest');

const ride = (number) => `0000000a-0000-4000-8000-${String(number).padStart(12, '0')}`;
const rides = (count) => Array.from({ length: count }, (_, number) => ride(number));

const INVALID = 'errors.profileInvalid';
const STORED = { id: 'u1', name: null, email: 'ada@example.com', createdAt: 'x' };
const OTHER_USER = { id: 'u2', name: 'Grace', email: 'grace@example.com', createdAt: 'y' };

function setUp({
  profiles = [STORED, OTHER_USER],
  authenticate = signedInAs('u1', { userEmail: 'ada@example.com' }),
  queued = [],
} = {}) {
  const { users, collaborators } = riderStores({ users: profiles, queued });
  const run = (readBody) =>
    updateProfile(jsonRequest(readBody), {
      ...collaborators,
      authenticate,
      now: fixedClock,
    });
  const withBody = (body) => async () => body;
  const writes = () => users.calls.filter((call) => call.operation !== 'read');
  return { users, run, withBody, writes };
}

describe('PATCH /api/me', () => {
  it('stores the chosen name and returns the profile', async () => {
    const { users, run, withBody } = setUp();

    const response = await run(withBody({ name: 'Ada Lovelace' }));

    expect(response.status).toBe(200);
    expect(response.jsonBody).toStrictEqual({
      id: 'u1',
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      createdAt: 'x',
      language: undefined,
    });
    expect(users.stored('u1', 'u1').name).toBe('Ada Lovelace');
  });

  it('stores a name with markup as typed (#574)', async () => {
    const { run, withBody } = setUp();

    expect((await run(withBody({ name: ' <b>Ada</b> ' }))).jsonBody.name).toBe('<b>Ada</b>');
  });

  it('stores the language, leaving the name untouched', async () => {
    const { users, run, withBody } = setUp({ profiles: [{ ...STORED, name: 'Ada' }] });

    const response = await run(withBody({ language: 'de' }));

    expect(response.jsonBody).toMatchObject({ name: 'Ada', language: 'de' });
    expect(users.stored('u1', 'u1')).toMatchObject({ name: 'Ada', language: 'de' });
  });

  it('stores the name, leaving the language untouched', async () => {
    const { users, run, withBody } = setUp({ profiles: [{ ...STORED, language: 'de' }] });

    await run(withBody({ name: 'New Name' }));

    expect(users.stored('u1', 'u1')).toMatchObject({ name: 'New Name', language: 'de' });
  });

  it('stores which rides were no trip in place of those before, and nothing else of it', async () => {
    const { users, run, withBody } = setUp({
      profiles: [{ ...STORED, name: 'Ada', notTrips: [ride(1)] }],
    });

    const response = await run(withBody({ notTrips: rides(500) }));

    expect(response.jsonBody).toMatchObject({ name: 'Ada', notTrips: rides(500) });
    expect(users.stored('u1', 'u1')).toMatchObject({
      name: 'Ada',
      notTrips: rides(500),
      schemaVersion: USER_SCHEMA_VERSION,
    });
  });

  it('creates the profile when GET /api/me has not run yet', async () => {
    const { users, run, withBody } = setUp({
      profiles: [],
      authenticate: signedInAs('u1', { userName: 'Ada', userEmail: 'ada@example.com' }),
    });

    const response = await run(withBody({ language: 'fr' }));

    expect(response.status).toBe(200);
    expect(users.stored('u1', 'u1')).toMatchObject({
      id: 'u1',
      name: 'Ada',
      email: 'ada@example.com',
      language: 'fr',
      createdAt: NOW.toISOString(),
    });
  });

  it('writes to the token user only, ignoring an id or email in the body', async () => {
    const { users, run, withBody } = setUp();

    await run(withBody({ name: 'Ada', id: 'u2', email: 'attacker@example.com', userId: 'u2' }));

    expect(users.stored('u1', 'u1')).toMatchObject({ name: 'Ada', email: 'ada@example.com' });
    expect(users.stored('u2', 'u2')).toEqual(expect.objectContaining(OTHER_USER));
    expect(users.calls.map(({ operation, id }) => [operation, id])).toEqual([
      ['read', 'u1'],
      ['patch', 'u1'],
    ]);
  });

  // The role is set by hand in the database, and a request can neither give, take nor read it.
  it.each([
    ['gives nobody the admin role', STORED, undefined],
    ['leaves the admin role where it is', { ...STORED, role: 'admin' }, 'admin'],
  ])('%s, whatever the body or the token says', async (_label, stored, role) => {
    const { users, run, withBody } = setUp({
      profiles: [stored],
      authenticate: signedInAs('u1', { role: 'admin', roles: ['admin'] }),
    });

    const response = await run(withBody({ name: 'Ada', role: 'owner', isAdmin: true }));

    expect(users.stored('u1', 'u1').role).toBe(role);
    expect(users.calls.at(-1).operations).toEqual([
      { op: 'set', path: '/name', value: 'Ada' },
      { op: 'set', path: '/schemaVersion', value: USER_SCHEMA_VERSION },
    ]);
    expect(Object.keys(response.jsonBody)).not.toContain('role');
  });

  it('keeps a role taken away while the name is saved', async () => {
    const { users, run, withBody } = setUp({ profiles: [{ ...STORED, role: 'admin' }] });
    users.beforeNext('patch', () => users.seed(STORED));

    await run(withBody({ name: 'Ada' }));

    expect(users.stored('u1', 'u1')).toMatchObject({ name: 'Ada' });
    expect(users.stored('u1', 'u1')).not.toHaveProperty('role');
  });

  it('answers 403 to a new rider while every place is taken, storing no profile', async () => {
    const { users, run, withBody } = setUp({ profiles: fullHouse() });

    expect(await run(withBody({ name: 'Ada' }))).toEqual(RIDERS_FULL);
    expect(users.stored('u1', 'u1')).toBeUndefined();
  });

  it.each([
    ['an empty name', { name: '   ' }],
    ['an unsupported language', { language: 'xx' }],
    ['none of the fields', {}],
    ['more rides than are kept', { notTrips: rides(501) }],
    ['a ride that has no id', { notTrips: ['t1'] }],
    ['a JSON null', null],
  ])('returns 400 for %s, writing nothing', async (_label, body) => {
    const { run, withBody, writes } = setUp();

    const response = await run(withBody(body));

    expect(response.status).toBe(400);
    expect(response.jsonBody.error).toBe(INVALID);
    expect(writes()).toEqual([]);
  });

  it('returns 400 for a body that is not JSON, writing nothing', async () => {
    const { run, writes } = setUp();

    const response = await run(async () => undefined);

    expect(response.status).toBe(400);
    expect(response.jsonBody.error).toBe(INVALID);
    expect(writes()).toEqual([]);
  });

  it('rethrows a body read failure that is not malformed JSON', async () => {
    const { run } = setUp();

    await expect(
      run(async () => {
        throw new TypeError('body stream already read');
      }),
    ).rejects.toThrow('body stream already read');
  });

  it('re-throws read errors other than 404', async () => {
    const { users, run, withBody } = setUp();
    users.failOn('read', { error: cosmosError(503, 'Service unavailable') });

    await expect(run(withBody({ name: 'Ada' }))).rejects.toThrow('Service unavailable');
  });

  it('returns 401 without reading or writing when the caller is not signed in', async () => {
    const { users, run, withBody } = setUp({ authenticate: signedOut });

    const response = await run(withBody({ name: 'Ada' }));

    expect(response.status).toBe(401);
    expect(users.calls).toEqual([]);
  });

  it('answers 410 and writes nothing while the account deletion is queued', async () => {
    const { run, withBody, writes } = setUp({
      profiles: [],
      authenticate: signedInAs('u1', { userOid: 'oid-1' }),
      queued: [{ id: 'oid-1', userId: 'u1' }],
    });

    const response = await run(withBody({ name: 'Ada' }));

    expect(response).toEqual({ status: 410, jsonBody: { error: 'errors.accountDeleted' } });
    expect(writes()).toEqual([]);
  });
});
