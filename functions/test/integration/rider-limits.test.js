'use strict';

// Who gets in, against the real store: its ETags decide the last place. The handlers run here on a
// `users` container of their own, since a full or paused service would refuse every other spec.

const { randomUUID } = require('node:crypto');
const db = require('../../src/lib/db');
const { createPlan } = require('../../src/CreatePlan/index');
const { deleteAccount } = require('../../src/DeleteAccount/index');
const { getMe } = require('../../src/GetMe/index');
const { getRiders } = require('../../src/GetRiders/index');
const { lookUpPlaces } = require('../../src/LookUpPlaces/index');
const { planRide } = require('../../src/PlanRoute/index');
const { updateLimits } = require('../../src/UpdateLimits/index');
const { updateProfile } = require('../../src/UpdateProfile/index');
const { updateRider } = require('../../src/UpdateRider/index');
const { uploadTour } = require('../../src/UploadTour/index');
const { LIMITS_ID } = require('../../src/lib/riderLimits');
const { signedInAs } = require('../fakes/collaborators');
const { jsonRequest } = require('../fakes/jsonRequest');
const { MEBIBYTE, limitsItem, RIDERS_FULL } = require('../fakes/riderStores');
const { SAMPLE_GPX, SAMPLE_PLAN } = require('./api');
const { assertEmulatorTargets } = require('./emulatorGuard');

const targets = assertEmulatorTargets();
process.env.COSMOS_CONNECTION_STRING = targets.cosmosConnectionString;
process.env.BLOB_CONNECTION_STRING = targets.blobConnectionString;
process.env.COSMOS_DATABASE ??= 'bikebuddy';

const usersContainer = db.usersContainer();
let users;

const emptied = async () => {
  for (const { id } of await db.listUsers(users))
    await db.deleteItem(users, { id, partitionKey: id });
};

// Kept from run to run: the Cosmos emulator sometimes fails to delete a container.
beforeAll(async () => {
  const { container } = await usersContainer.database.containers.createIfNotExists({
    id: 'users-rider-limits',
    partitionKey: { paths: ['/id'] },
  });
  users = container;
  await emptied();
}, 60_000);

afterEach(emptied);

const signedIn = (userId) => ({
  authenticate: signedInAs(userId, { userName: 'Ada' }),
  usersContainer: () => users,
});
const me = (userId) => getMe({}, signedIn(userId));
const patch = (handler, body, { as, params }) =>
  handler(
    jsonRequest(async () => body, { params }),
    signedIn(as),
  );
const upload = (userId) =>
  uploadTour(
    { query: new URLSearchParams() },
    {
      ...signedIn(userId),
      parseFile: async () => ({ buffer: Buffer.from(SAMPLE_GPX), fields: { name: 'Limits' } }),
    },
  );
const leave = (userId) => deleteAccount({}, signedIn(userId));

const newRiders = (count) => Array.from({ length: count }, () => randomUUID());
const seedUsers = async (userIds, fields = {}) => {
  for (const id of userIds) await db.createItem(users, { id, name: 'Ada', ...fields });
};
const seedLimits = (changes) => db.upsertItem(users, limitsItem(changes));
const storedLimits = () => db.readItem(users, { id: LIMITS_ID, partitionKey: LIMITS_ID });
const statusesOf = (responses) => responses.map(({ status }) => status).sort();

test('riders from before the limits all count and all get in, more than 20 too', async () => {
  const existing = newRiders(21);
  await seedUsers(existing);

  expect((await me(existing[0])).status).toBe(200);
  expect(await me(randomUUID())).toEqual(RIDERS_FULL);

  expect(statusesOf(await Promise.all(existing.map(me)))).toEqual(existing.map(() => 200));
  const { riders, adminSeen } = await storedLimits();
  expect(riders.map(({ id }) => id).sort()).toEqual([...existing].sort());
  expect(adminSeen).toBe(false);
}, 60_000);

test('of five signing up for the last place at once exactly one gets it', async () => {
  const [settled] = newRiders(1);
  await seedUsers([settled]);
  await seedLimits({ riderIds: [settled], riderLimit: 2 });

  const responses = await Promise.all(newRiders(5).map(me));

  expect(statusesOf(responses)).toEqual([200, 403, 403, 403, 403]);
  expect((await storedLimits()).riders).toHaveLength(2);
  // Two riders and the limits: whoever was refused left no document behind.
  expect(await db.listUsers(users)).toHaveLength(3);
});

test('thirty signing up at once all get in while there is room', async () => {
  await seedLimits({ riderLimit: 100 });
  const newcomers = newRiders(30);

  const responses = await Promise.all(newcomers.map(me));

  expect(statusesOf(responses)).toEqual(newcomers.map(() => 200));
  expect((await storedLimits()).riders.map(({ id }) => id).sort()).toEqual([...newcomers].sort());
}, 60_000);

test('five requests of one new rider take one place', async () => {
  const [newcomer] = newRiders(1);

  const responses = await Promise.all(Array.from({ length: 5 }, () => me(newcomer)));

  expect(statusesOf(responses)).toEqual([200, 200, 200, 200, 200]);
  expect((await storedLimits()).riders.map(({ id }) => id)).toEqual([newcomer]);
});

test('whoever is refused can store nothing and use nothing by calling the API itself', async () => {
  const [stranger] = newRiders(1);
  await seedLimits({ riderIds: ['somebody'], riderLimit: 1 });
  const elsewhere = vi.fn();
  const post = (handler, body, collaborators) =>
    handler(
      jsonRequest(async () => body),
      { ...signedIn(stranger), ...collaborators },
    );
  const planned = { stops: SAMPLE_PLAN.stops, motorwayKm: 0, curvy: false, roundTrip: false };

  const responses = [
    await upload(stranger),
    await patch(updateProfile, { name: 'Let me in' }, { as: stranger }),
    await post(createPlan, { ...SAMPLE_PLAN, id: randomUUID() }),
    await post(planRide, planned, { routing: { findRoutes: elsewhere } }),
    await post(
      lookUpPlaces,
      { text: 'Alps', language: 'en' },
      { places: { findPlaces: elsewhere } },
    ),
  ];

  expect(responses).toEqual(responses.map(() => RIDERS_FULL));
  expect(elsewhere).not.toHaveBeenCalled();
  expect((await db.listUsers(users)).map(({ id }) => id)).toEqual([LIMITS_ID]);
  // The sign-in account Microsoft keeps can still be deleted.
  expect((await leave(stranger)).status).toBe(204);
});

test('a sign-up during the deletion of the same account leaves nothing behind', async () => {
  const deletions = db.deletionsContainer();
  const leavers = Array.from({ length: 10 }, () => ({ userId: randomUUID(), oid: randomUUID() }));
  try {
    for (const { userId, oid } of leavers) {
      const caller = {
        ...signedIn(userId),
        authenticate: signedInAs(userId, { userOid: oid }),
      };
      const [, left] = await Promise.all([getMe({}, caller), deleteAccount({}, caller)]);
      expect(left.status).toBe(204);
    }

    // The deletion job refuses an entry whose rider has a document.
    expect((await db.listUsers(users)).map(({ id }) => id)).toEqual([LIMITS_ID]);
    expect((await storedLimits()).riders).toEqual([]);
  } finally {
    for (const { oid: id } of leavers)
      await db.deleteItemIfExists(deletions, { id, partitionKey: id });
  }
});

test('a deleted account frees its place for the next rider', async () => {
  const [leaving, waiting] = newRiders(2);
  await seedUsers([leaving]);
  await seedLimits({ riderIds: [leaving], riderLimit: 1 });
  expect(await me(waiting)).toEqual(RIDERS_FULL);

  expect((await leave(leaving)).status).toBe(204);
  expect((await leave(leaving)).status).toBe(204);

  expect((await me(waiting)).status).toBe(200);
  expect((await storedLimits()).riders.map(({ id }) => id)).toEqual([waiting]);
});

test.each([
  ['missing', () => {}],
  ['unreadable', () => seedLimits({ riders: 'gone', riderLimit: 'many' })],
  ['without the riders', () => seedLimits({ riderIds: [] })],
  ['full', () => seedLimits({ riderIds: ['somebody'], riderLimit: 1 })],
  ['paused', () => seedLimits({ paused: true })],
])('with the limits %s, riders and the admin sign in and upload as before', async (_label, set) => {
  const [rider, admin] = newRiders(2);
  await seedUsers([rider]);
  await seedUsers([admin], { role: 'admin' });
  await set();
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    for (const userId of [rider, admin]) {
      expect((await me(userId)).status).toBe(200);
      expect((await upload(userId)).status).toBe(201);
      expect((await me(userId)).jsonBody.space.usedBytes).toBe(Buffer.byteLength(SAMPLE_GPX));
    }
  } finally {
    logged.mockRestore();
  }
  await Promise.all([leave(rider), leave(admin)]);
});

test('the admin page repairs the list, and its changes hold for the next request', async () => {
  const [admin, missing, newcomer] = newRiders(3);
  await seedUsers([admin], { role: 'admin' });
  await seedUsers([missing]);
  await seedLimits({ riderIds: [admin, 'left-long-ago'], adminSeen: false });
  expect((await me(missing)).jsonBody.space.limitBytes).toBe(5 * 1024 * MEBIBYTE);
  expect((await me(admin)).jsonBody.isAdmin).toBe(true);
  expect((await me(missing)).jsonBody.space.limitBytes).toBe(250 * MEBIBYTE);

  const { limits, riders } = (await getRiders({}, signedIn(admin))).jsonBody;
  expect(riders.map(({ id }) => id)).toEqual([admin, missing]);

  const changed = await patch(
    updateLimits,
    { riderLimit: 1, spaceLimitBytes: 50 * MEBIBYTE, revision: limits.revision },
    { as: admin },
  );
  expect(changed.jsonBody).toMatchObject({ riderLimit: 1, spaceLimitBytes: 50 * MEBIBYTE });
  expect((await me(missing)).jsonBody.space.limitBytes).toBe(50 * MEBIBYTE);
  expect(await me(newcomer)).toEqual(RIDERS_FULL);

  const params = { riderId: missing };
  await patch(updateRider, { moreSpace: true }, { as: admin, params });
  expect((await me(missing)).jsonBody.space.limitBytes).toBe(5 * 1024 * MEBIBYTE);
});
