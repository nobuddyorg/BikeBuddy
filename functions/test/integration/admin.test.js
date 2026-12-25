'use strict';

// The admin's endpoints over HTTP: the role in the caller's own document opens them, and nothing a
// request carries does. The rejected tokens are authorization-tokens.test.js's.

const { randomUUID } = require('node:crypto');
const db = require('../../src/lib/db');
const { connectHarness } = require('./harness');
const { assertEmulatorTargets } = require('./emulatorGuard');
const { ADMIN_ENDPOINTS, named } = require('./endpoints');
const { geotaggedJpeg } = require('../fixtures/jpegs');

let harness;
let admin;
let rider;
let secretName;

/** What the operator does by hand in the database's own editor. */
async function setRole(user, role) {
  const id = user.userId;
  const document = await db.readItem(db.usersContainer(), { id, partitionKey: id });
  await db.upsertItem(db.usersContainer(), { ...document, role });
}

const riderIn = ({ riders }, { userId }) => riders.find(({ id }) => id === userId);

beforeAll(async () => {
  // db.js reads the emulator the host was started against; the guard refuses anything else.
  process.env.COSMOS_CONNECTION_STRING = assertEmulatorTargets().cosmosConnectionString;
  process.env.COSMOS_DATABASE ??= 'bikebuddy';
  harness = await connectHarness();
  admin = harness.newUser();
  rider = harness.newUser();
  secretName = `Secret ride ${randomUUID()}`;
  rider.tourId = await rider.api.createTour({ name: secretName });
  rider.photo = await rider.api.addPhoto({ tourId: rider.tourId, jpeg: await geotaggedJpeg() });
  await rider.api.createPlan();
  await admin.api.readJson('/me');
  await setRole(admin, 'admin');
}, 60_000);

afterAll(async () => {
  await Promise.all([admin?.api.deleteAccount(), rider?.api.deleteAccount()]);
});

const targetNow = async () => ({
  riderId: rider.userId,
  limitsRevision: (await admin.api.readJson('/admin/riders')).limits.revision,
});

test.each(named(ADMIN_ENDPOINTS))(
  '%s answers the admin, and 403 to every other rider, about themselves too',
  async (_name, endpoint) => {
    const target = await targetNow();
    const before = await rider.api.readJson('/me');

    const refused = await endpoint.send(rider.api, target);

    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ error: 'errors.notAdmin' });
    expect(await rider.api.readJson('/me')).toEqual(before);
    expect((await endpoint.send(admin.api, target)).status).toBe(200);
  },
);

test.each(named(ADMIN_ENDPOINTS))(
  '%s believes no role in a token, from a rider or somebody unknown',
  async (_name, endpoint) => {
    const target = await targetNow();
    const claims = { role: 'admin', roles: ['admin'], extension_role: 'admin' };

    for (const userId of [rider.userId, randomUUID()]) {
      const caller = harness.withToken(harness.tokens.tokenFor({ userId, claims }));
      expect((await endpoint.send(caller, target)).status).toBe(403);
    }
  },
);

test('no request sets, takes away or reads out the role', async () => {
  const body = { name: 'Still a rider', role: 'admin', isAdmin: true };
  for (const user of [rider, admin]) {
    expect((await user.api.sendJson('/me', { method: 'PATCH', body })).status).toBe(200);
  }

  expect(await rider.api.readJson('/me')).toMatchObject({ isAdmin: false });
  const me = await admin.api.readJson('/me');
  expect(me).toMatchObject({ isAdmin: true });
  expect(me).not.toHaveProperty('role');
  expect((await admin.api.readJson('/me/export')).user).not.toHaveProperty('role');
});

test('a role taken away counts from the very next request', async () => {
  const former = harness.newUser();
  await former.api.readJson('/me');
  try {
    await setRole(former, 'admin');
    expect((await former.api.request('/admin/riders')).status).toBe(200);

    await setRole(former, undefined);
    expect((await former.api.request('/admin/riders')).status).toBe(403);
  } finally {
    await former.api.deleteAccount();
  }
});

test('the list says how much a rider stores, and nothing about what', async () => {
  const listed = await admin.api.readJson('/admin/riders');

  expect(riderIn(listed, admin)).toMatchObject({ isAdmin: true, usedBytes: 0 });
  const entry = riderIn(listed, rider);
  expect(Object.keys(entry).sort()).toEqual(
    ['id', 'isAdmin', 'joinedAt', 'moreSpace', 'name', 'usedBytes'].sort(),
  );
  const { space } = await rider.api.readJson('/me');
  expect(space.usedBytes).toBeGreaterThan(0);
  expect(entry.usedBytes).toBe(space.usedBytes);
  const everything = JSON.stringify(listed);
  for (const secret of [secretName, rider.tourId, rider.photo.id, '@integration.test']) {
    expect(everything).not.toContain(secret);
  }
});

test('the switch gives a rider more space, and takes it back', async () => {
  const switchTo = (moreSpace) =>
    admin.api.sendJson(`/admin/riders/${rider.userId}`, { method: 'PATCH', body: { moreSpace } });
  const limitNow = async () => (await rider.api.readJson('/me')).space.limitBytes;

  expect((await switchTo(false)).status).toBe(200);
  const usual = await limitNow();
  expect((await switchTo(true)).status).toBe(200);

  expect(usual).toBe(250 * 1024 ** 2);
  expect(await limitNow()).toBe(5 * 1024 ** 3);
  // Lowering the limit under what is stored hides and deletes nothing.
  expect((await switchTo(false)).status).toBe(200);
  expect((await rider.api.request(`/tours/${rider.tourId}`)).status).toBe(200);
});

test('an unknown rider answers 404, and limits read long ago 409', async () => {
  const unknown = await admin.api.sendJson(`/admin/riders/${randomUUID()}`, {
    method: 'PATCH',
    body: { moreSpace: true },
  });
  const stale = await admin.api.sendJson('/admin/limits', {
    method: 'PATCH',
    body: { paused: true, revision: 'long ago' },
  });

  expect([unknown.status, stale.status]).toEqual([404, 409]);
  expect((await admin.api.readJson('/admin/riders')).limits.paused).toBe(false);
});

test('there is no unversioned path to any of it', async () => {
  expect((await admin.api.requestUnversioned('/admin/riders')).status).toBe(404);
});
