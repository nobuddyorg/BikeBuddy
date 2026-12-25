'use strict';

// The per-rider limits against the real host and stores: a refusal writes and reads nothing.

const { randomUUID } = require('node:crypto');
const { exportData } = require('../../src/ExportData/index');
const { getMapData } = require('../../src/GetMapData/index');
const { uploadTour } = require('../../src/UploadTour/index');
const { createRateLimiter } = require('../../src/lib/rateLimit');
const { fixedClock, signedInAs } = require('../fakes/collaborators');
const { SAMPLE_GPX } = require('./api');
const { connectHarness } = require('./harness');
const { assertEmulatorTargets } = require('./emulatorGuard');

let harness;
let rider;

beforeAll(async () => {
  // db.js reads the emulator the host was started against; the guard refuses anything else.
  const targets = assertEmulatorTargets();
  process.env.COSMOS_CONNECTION_STRING = targets.cosmosConnectionString;
  process.env.BLOB_CONNECTION_STRING = targets.blobConnectionString;
  process.env.COSMOS_DATABASE ??= 'bikebuddy';
  harness = await connectHarness();
});

beforeEach(() => {
  rider = harness.newUser();
});

afterEach(async () => {
  await rider.api.deleteAccount();
});

const refusals = (responses) => responses.filter(({ status }) => status === 429);

// The host's limits are raised for the other specs, so these handlers run here on the real stores.
it.each([
  ['GET /map', getMapData, 'errors.mapRateLimited'],
  ['GET /me/export', exportData, 'errors.exportRateLimited'],
])('answers 429 with Retry-After for %s over the rate', async (_label, handler, errorKey) => {
  await rider.api.readJson('/me');
  const rateLimiter = createRateLimiter({ capacity: 2, refillIntervalMs: 60_000 });
  const load = (userId) =>
    handler(
      { query: new URLSearchParams(), headers: new Headers() },
      { authenticate: signedInAs(userId), rateLimiter, now: fixedClock },
    );
  expect([await load(rider.userId), await load(rider.userId)]).toEqual([
    expect.objectContaining({ status: 200 }),
    expect.objectContaining({ status: 200 }),
  ]);

  expect(await load(rider.userId)).toEqual({
    status: 429,
    headers: { 'Retry-After': '60' },
    jsonBody: { error: errorKey },
  });
  // Another rider's budget is their own.
  expect((await load(randomUUID())).status).toBe(200);
});

it('answers 429 for an export while another one of the same rider runs', async () => {
  const responses = await Promise.all(
    Array.from({ length: 10 }, () => rider.api.request('/me/export')),
  );

  expect(refusals(responses).length).toBeGreaterThan(0);
  for (const response of refusals(responses)) {
    expect(response.headers.get('retry-after')).toBe('30');
    expect(await response.json()).toEqual({ error: 'errors.exportRateLimited' });
  }
  expect((await rider.api.request('/me/export')).status).toBe(200);
});

// The host's allowance is gigabytes, so this one runs here with a small one too.
it('counts the bytes of a tour that was deleted again towards the upload allowance', async () => {
  const buffer = Buffer.from(SAMPLE_GPX);
  const byteLimiter = createRateLimiter({ capacity: buffer.length, refillIntervalMs: 60_000 });
  const upload = () =>
    uploadTour(
      { query: new URLSearchParams(), headers: new Headers() },
      {
        authenticate: signedInAs(rider.userId),
        byteLimiter,
        parseFile: async () => ({
          filename: 'ride.gpx',
          mimeType: 'application/gpx+xml',
          buffer,
          fields: { name: `Allowance ${randomUUID()}` },
        }),
      },
    );
  const first = await upload();
  expect(first.status).toBe(201);
  const removed = await rider.api.request(`/tours/${first.jsonBody.id}`, { method: 'DELETE' });
  expect(removed.status).toBe(204);

  const second = await upload();

  expect(second.status).toBe(429);
  expect(second.jsonBody).toEqual({ error: 'errors.rateLimited' });
  expect(await rider.api.readJson('/tours')).toEqual([]);
});
