'use strict';

// A picture of the rider's own as the cover of a collection or a trip, from the upload to its blobs being gone.

const { randomUUID } = require('node:crypto');
const { SAMPLE_COLLECTION } = require('./api');
const { connectHarness } = require('./harness');
const { blobNameOf, statusOf } = require('./views');
const { geotaggedJpeg } = require('../fixtures/jpegs');

let harness;
let jpeg;
let rider;

beforeAll(async () => {
  harness = await connectHarness();
  jpeg = await geotaggedJpeg();
});

beforeEach(() => {
  rider = harness.newUser();
});

afterEach(async () => {
  await rider.api.deleteAccount();
});

const read = (id) => rider.api.readJson(`/collections/${id}`);
const listed = async (id) =>
  (await rider.api.readJson('/collections')).collections.find((row) => row.id === id);
const remove = (path) => rider.api.request(path, { method: 'DELETE' });
const linksOf = ({ url, thumbUrl }) => [url, thumbUrl];
const statusesOf = (ownCover) => Promise.all(linksOf(ownCover).map(statusOf));

async function upload(collectionId) {
  const response = await rider.api.uploadCover({ collectionId, jpeg });
  expect(response.status).toBe(201);
  return (await response.json()).ownCover;
}

describe('POST /api/collections/{collectionId}/cover', () => {
  test.each([['collection'], ['trip']])(
    'gives a %s without any ride its cover, under the prefix of the rider',
    async (kind) => {
      const isTrip = kind === 'trip';
      const { id } = await (isTrip ? rider.api.createTrip() : rider.api.createCollection());
      const before = (await read(id)).collection;

      const ownCover = await upload(id);

      expect(linksOf(ownCover).map(blobNameOf)).toEqual([
        `${rider.userId}/covers/${ownCover.id}.jpg`,
        `${rider.userId}/covers/${ownCover.id}_thumb.jpg`,
      ]);
      expect(await statusesOf(ownCover)).toEqual([200, 200]);
      const answered = await read(id);
      expect(answered.collection).toEqual(before);
      expect(linksOf(answered.ownCover).map(blobNameOf)).toEqual(linksOf(ownCover).map(blobNameOf));
      expect(blobNameOf((await listed(id)).coverUrl)).toBe(blobNameOf(ownCover.thumbUrl));
    },
    60_000,
  );

  test('outlives a save of a page that read the collection before it', async () => {
    const { id } = await rider.api.createCollection();
    const ownCover = await upload(id);

    const saved = await rider.api.sendJson(`/collections/${id}`, {
      method: 'PUT',
      body: {
        saveId: randomUUID(),
        revision: 1,
        collection: { ...SAMPLE_COLLECTION, name: 'Renamed' },
      },
    });

    expect(saved.status).toBe(200);
    const answered = await read(id);
    expect(answered.collection.name).toBe('Renamed');
    expect(answered.ownCover.id).toBe(ownCover.id);
  }, 60_000);

  test('replaces an earlier one, whose blobs are gone', async () => {
    const { id } = await rider.api.createCollection();
    const first = await upload(id);

    const second = await upload(id);

    expect((await read(id)).ownCover.id).toBe(second.id);
    expect(await statusesOf(first)).toEqual([404, 404]);
    expect(await statusesOf(second)).toEqual([200, 200]);
  }, 60_000);

  test('refuses what is no picture, and stores nothing', async () => {
    const { id } = await rider.api.createCollection();

    const refused = await rider.api.uploadCover({
      collectionId: id,
      jpeg: Buffer.from('no picture'),
    });

    expect(refused.status).toBe(400);
    expect(await read(id)).not.toHaveProperty('ownCover');
  });
});

describe('the end of a cover', () => {
  test('takes its blobs, whether it is removed or its collection is deleted', async () => {
    const { id } = await rider.api.createCollection();
    const removed = await upload(id);

    expect((await remove(`/collections/${id}/cover`)).status).toBe(204);
    expect((await remove(`/collections/${id}/cover`)).status).toBe(204);

    expect(await statusesOf(removed)).toEqual([404, 404]);
    expect(await read(id)).not.toHaveProperty('ownCover');
    expect(await listed(id)).not.toHaveProperty('coverUrl');

    const deletedWithIt = await upload(id);
    expect((await remove(`/collections/${id}`)).status).toBe(204);
    expect(await statusesOf(deletedWithIt)).toEqual([404, 404]);
  }, 60_000);
});
