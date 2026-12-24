'use strict';

// The per-rider limits against the real host and stores: a refusal writes and reads nothing.

const { randomUUID } = require('node:crypto');
const { uploadTour } = require('../../src/UploadTour/index');
const { createRateLimiter } = require('../../src/lib/rateLimit');
const { signedInAs } = require('../fakes/collaborators');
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

// The host's allowance is gigabytes, so the handler runs here on the real stores with a small one.
it('counts the bytes of a tour that was deleted again towards the upload allowance', async () => {
  const buffer = Buffer.from(SAMPLE_GPX);
  const byteLimiter = createRateLimiter({ capacity: buffer.length, refillIntervalMs: 60_000 });
  const upload = () =>
    uploadTour(
      { query: new URLSearchParams() },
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
