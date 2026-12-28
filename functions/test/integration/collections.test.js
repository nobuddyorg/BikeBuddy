'use strict';

const { randomUUID } = require('node:crypto');
const db = require('../../src/lib/db');
const { ISO_TIMESTAMP_PATTERN, SAMPLE_COLLECTION, SAMPLE_PLAN } = require('./api');
const { assertEmulatorTargets } = require('./emulatorGuard');
const { connectHarness } = require('./harness');
const { blobNameOf, statusOf } = require('./views');
const { geotaggedJpeg } = require('../fixtures/jpegs');

let harness;
let jpeg;
let rider;

beforeAll(async () => {
  // db.js reads the emulator the host was started against; the guard refuses anything else.
  process.env.COSMOS_CONNECTION_STRING = assertEmulatorTargets().cosmosConnectionString;
  process.env.COSMOS_DATABASE ??= 'bikebuddy';
  harness = await connectHarness();
  jpeg = await geotaggedJpeg();
});

// A rider per test: each starts without collections.
beforeEach(() => {
  rider = harness.newUser();
});

afterEach(async () => {
  await rider.api.deleteAccount();
});

const read = (id) => rider.api.readJson(`/collections/${id}`);
const readList = async () => (await rider.api.readJson('/collections')).collections;
const save = (id, { saveId = randomUUID(), revision, ...changes }) =>
  rider.api.sendJson(`/collections/${id}`, {
    method: 'PUT',
    body: { saveId, revision, collection: { ...SAMPLE_COLLECTION, ...changes } },
  });
const deleteTour = async (tourId) => {
  const response = await rider.api.request(`/tours/${tourId}`, { method: 'DELETE' });
  expect(response.status).toBe(204);
};

describe('POST and GET /api/collections', () => {
  test('a collection is read back whole with its tours, and listed with their ids alone', async () => {
    const id = randomUUID();
    const first = await rider.api.createTour({ name: 'First' });
    const second = await rider.api.createTour({ name: 'Second' });
    const photo = await rider.api.addPhoto({ tourId: first, jpeg });
    const picture = { tourId: first, imageId: photo.id };
    const collection = {
      ...SAMPLE_COLLECTION,
      description: 'Both',
      order: 'own',
      tourIds: [second, first],
      highlights: [picture],
      cover: picture,
      texts: [{ tourId: second, title: 'Up', text: 'Rain', quote: 'Again' }],
    };

    const created = await rider.api.sendJson('/collections', {
      method: 'POST',
      body: { id, ...collection },
    });

    expect(created.status).toBe(201);
    expect(created.headers.get('location')).toBe(`/api/v1/collections/${id}`);
    const { updatedAt, ...answer } = await created.json();
    expect(answer).toEqual({ id, revision: 1 });
    expect(updatedAt).toMatch(ISO_TIMESTAMP_PATTERN);

    const detail = await read(id);
    expect(detail.collection).toEqual({
      ...collection,
      id,
      revision: 1,
      createdAt: updatedAt,
      updatedAt,
    });
    expect(detail.tours.map(({ name }) => name)).toEqual(['Second', 'First']);
    expect(detail.tours[1].images).toEqual([
      expect.objectContaining({ id: photo.id, lat: photo.lat, lon: photo.lon }),
    ]);
    expect(detail.highlights.suggested).toEqual([]);
    for (const signed of [...detail.highlights.chosen, detail.highlights.cover]) {
      expect(signed).toMatchObject(picture);
      expect(await statusOf(signed.url)).toBe(200);
      expect(await statusOf(signed.thumbUrl)).toBe(200);
    }

    const [row] = await readList();
    const { coverUrl, ...summary } = row;
    expect(summary).toEqual({
      id,
      kind: 'collection',
      name: SAMPLE_COLLECTION.name,
      tourCount: 2,
      tourIds: [second, first],
      planIds: [],
      updatedAt,
    });
    expect(blobNameOf(coverUrl)).toBe(`${rider.userId}/${first}/${photo.id}_thumb.jpg`);
    expect(await statusOf(coverUrl)).toBe(200);
  }, 60_000);

  test('a photo nobody chose is suggested, and stands for the collection until one is', async () => {
    const tourId = await rider.api.createTour({ name: 'With a photo' });
    const photo = await rider.api.addPhoto({ tourId, jpeg });
    const { id } = await rider.api.createCollection({ tourIds: [tourId] });

    const { collection, highlights } = await read(id);

    expect(collection).not.toHaveProperty('cover');
    expect(highlights.chosen).toEqual([]);
    expect(highlights.suggested).toEqual([
      { tourId, imageId: photo.id, url: expect.any(String), thumbUrl: expect.any(String) },
    ]);
    expect(highlights.cover.imageId).toBe(photo.id);
    const [{ coverUrl }] = await readList();
    expect(blobNameOf(coverUrl)).toBe(`${rider.userId}/${tourId}/${photo.id}_thumb.jpg`);
  });

  test('a collection sent twice, even at once, is stored once and answered every time', async () => {
    const id = randomUUID();
    const send = () =>
      rider.api.sendJson('/collections', { method: 'POST', body: { id, ...SAMPLE_COLLECTION } });

    const responses = await Promise.all([send(), send(), send()]);
    const late = await send();

    const answers = await Promise.all([...responses, late].map((response) => response.json()));
    expect([...responses, late].map(({ status }) => status)).toEqual([201, 201, 201, 201]);
    for (const answer of answers) expect(answer).toEqual(answers[0]);
    expect(await readList()).toHaveLength(1);
  });

  test("a collection with the id of another rider's is the caller's own and leaves theirs", async () => {
    const other = harness.newUser();
    try {
      const { id } = await other.api.createCollection({ name: 'Theirs' });

      await rider.api.createCollection({ id, name: 'Mine' });

      expect((await read(id)).collection.name).toBe('Mine');
      expect((await other.api.readJson(`/collections/${id}`)).collection.name).toBe('Theirs');
    } finally {
      await other.api.deleteAccount();
    }
  });

  test('a collection with a field the API does not know answers 400 and is not stored', async () => {
    const response = await rider.api.sendJson('/collections', {
      method: 'POST',
      body: { ...SAMPLE_COLLECTION, id: randomUUID(), theme: 'dark' },
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'errors.collectionInvalid' });
    expect(await readList()).toEqual([]);
  });

  test('a kind of a later release is not listed, and answers 404', async () => {
    const journal = { id: randomUUID(), userId: rider.userId, kind: 'journal', name: 'Vosges' };
    await db.upsertItem(db.collectionsContainer(), journal);

    const answers = await Promise.all([
      rider.api.request(`/collections/${journal.id}`),
      save(journal.id, { revision: 1 }),
      rider.api.request(`/collections/${journal.id}`, { method: 'DELETE' }),
    ]);

    expect(answers.map(({ status }) => status)).toEqual([404, 404, 404]);
    expect(await readList()).toEqual([]);
    expect(
      await db.readItem(db.collectionsContainer(), { id: journal.id, partitionKey: rider.userId }),
    ).toMatchObject(journal);
  });
});

describe('PUT /api/collections/{collectionId}', () => {
  test('of saves racing from one revision, exactly one wins and the others answer 409', async () => {
    const { id } = await rider.api.createCollection();
    const names = ['Laptop', 'Phone', 'Tablet', 'Desktop'];

    const responses = await Promise.all(names.map((name) => save(id, { revision: 1, name })));

    const statuses = responses.map(({ status }) => status);
    expect([...statuses].sort()).toEqual([200, 409, 409, 409]);
    const winner = statuses.indexOf(200);
    const answers = await Promise.all(responses.map((response) => response.json()));
    expect(answers[winner]).toMatchObject({ id, revision: 2 });
    for (const refusal of answers.toSpliced(winner, 1)) {
      expect(refusal).toEqual({ error: 'errors.collectionChanged' });
    }
    expect((await read(id)).collection).toMatchObject({ name: names[winner], revision: 2 });
  });

  test('a save sent again answers 200 and changes nothing, even after a newer one', async () => {
    const { id } = await rider.api.createCollection();
    const lost = { saveId: randomUUID(), revision: 1, name: 'Sent twice' };
    const first = await (await save(id, lost)).json();

    const again = await save(id, lost);
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual(first);
    const newer = await (await save(id, { revision: 2, name: 'Newer' })).json();
    const late = await save(id, lost);

    expect(late.status).toBe(200);
    expect(await late.json()).toEqual(newer);
    expect((await read(id)).collection).toMatchObject({ name: 'Newer', revision: 3 });
  });

  test('one save sent several times at once answers 200 every time and is written once', async () => {
    const { id } = await rider.api.createCollection();
    const twice = { saveId: randomUUID(), revision: 1, name: 'Impatient' };

    const responses = await Promise.all([save(id, twice), save(id, twice), save(id, twice)]);

    expect(responses.map(({ status }) => status)).toEqual([200, 200, 200]);
    const answers = await Promise.all(responses.map((response) => response.json()));
    for (const answer of answers) expect(answer).toMatchObject({ id, revision: 2 });
    expect((await read(id)).collection).toMatchObject({ name: 'Impatient', revision: 2 });
  });

  test('a later save from an old revision answers 409 and changes nothing', async () => {
    const { id } = await rider.api.createCollection();
    expect((await save(id, { revision: 1, name: 'Newer' })).status).toBe(200);

    const stale = await save(id, { revision: 1, name: 'Stale' });

    expect(stale.status).toBe(409);
    expect((await read(id)).collection.name).toBe('Newer');
  });
});

describe('a tour deleted while it is in a collection', () => {
  test('is left out with its highlight, cover and text, and forgotten at the next save', async () => {
    const kept = await rider.api.createTour({ name: 'Kept' });
    const doomed = await rider.api.createTour({ name: 'Doomed' });
    const photo = await rider.api.addPhoto({ tourId: doomed, jpeg });
    const picture = { tourId: doomed, imageId: photo.id };
    const { id } = await rider.api.createCollection({
      tourIds: [doomed, kept],
      highlights: [picture],
      cover: picture,
      texts: [{ tourId: doomed, title: 'Gone', text: '', quote: '' }],
    });

    await deleteTour(doomed);

    const { collection, tours, highlights } = await read(id);
    expect(tours.map((tour) => tour.id)).toEqual([kept]);
    expect(collection).toMatchObject({ tourIds: [kept], highlights: [], texts: [] });
    expect(collection).not.toHaveProperty('cover');
    expect(highlights).toEqual({ chosen: [], suggested: [] });

    const { tourIds, texts } = collection;
    expect((await save(id, { revision: 1, tourIds, texts })).status).toBe(200);
    const stored = await db.readItem(db.collectionsContainer(), {
      id,
      partitionKey: rider.userId,
    });
    expect(JSON.stringify(stored)).not.toContain(doomed);
    expect((await readList())[0]).toMatchObject({ tourCount: 1, tourIds: [kept] });
  }, 60_000);
});

describe('the planned routes of a collection', () => {
  test('are read in their own order beside the tours, and listed with their ids', async () => {
    const tourId = await rider.api.createTour({ name: 'Ridden' });
    const plan = await rider.api.createPlan({ ...SAMPLE_PLAN, name: 'Still to ride' });
    const itemOrder = [plan.id, tourId];
    const { id } = await rider.api.createCollection({
      ...{ order: 'own', tourIds: [tourId], planIds: [plan.id], itemOrder },
    });

    const { collection, plans, tours } = await read(id);

    expect(collection).toMatchObject({ planIds: [plan.id], itemOrder });
    expect(tours).toHaveLength(1);
    expect(plans).toEqual([
      {
        id: plan.id,
        name: 'Still to ride',
        updatedAt: plan.updatedAt,
        places: SAMPLE_PLAN.stops.flatMap(({ name }) => name ?? []),
        distanceKm: SAMPLE_PLAN.route.distanceKm,
        durationSeconds: SAMPLE_PLAN.route.durationSeconds,
        outline: SAMPLE_PLAN.route.points,
      },
    ]);
    expect((await readList())[0]).toMatchObject({ tourCount: 1, planIds: [plan.id] });
  }, 60_000);

  test("another rider's plan and a deleted one are left out, and the next save drops them", async () => {
    const other = harness.newUser();
    try {
      const foreign = await other.api.createPlan({ ...SAMPLE_PLAN, name: 'Not yours' });
      const [kept, deleted] = [await rider.api.createPlan(), await rider.api.createPlan()];
      const planIds = [foreign.id, kept.id, deleted.id];
      const { id } = await rider.api.createCollection({
        order: 'own',
        planIds,
        itemOrder: planIds,
      });
      const { status } = await rider.api.request(`/plans/${deleted.id}`, { method: 'DELETE' });
      expect(status).toBe(204);

      const detail = await read(id);

      expect(detail.collection).toMatchObject({ planIds: [kept.id], itemOrder: [kept.id] });
      expect(detail.plans.map((plan) => plan.id)).toEqual([kept.id]);
      expect(JSON.stringify(detail)).not.toContain('Not yours');

      const { revision, planIds: left, itemOrder } = detail.collection;
      const saved = await save(id, { revision, order: 'own', planIds: left, itemOrder });
      expect(saved.status).toBe(200);
      const stored = await db.readItem(db.collectionsContainer(), {
        id,
        partitionKey: rider.userId,
      });
      expect(stored).toMatchObject({ planIds: [kept.id], itemOrder: [kept.id] });
      expect(await other.api.readJson('/plans')).toHaveLength(1);
    } finally {
      await other.api.deleteAccount();
    }
  }, 60_000);
});

describe('the archive', () => {
  test('is listed and read, outlives an older app, and gives a collection back', async () => {
    const { id } = await rider.api.createCollection();
    const archivedNow = async () => [
      (await read(id)).collection.archived,
      (await readList()).find((row) => row.id === id).archived,
    ];

    expect((await save(id, { revision: 1, archived: true })).status).toBe(200);
    expect(await archivedNow()).toEqual([true, true]);
    expect((await save(id, { revision: 2 })).status).toBe(200);
    expect(await archivedNow()).toEqual([true, true]);
    expect((await save(id, { revision: 3, archived: false })).status).toBe(200);
    expect(await archivedNow()).toEqual([undefined, undefined]);
  });
});

describe('the rule of a collection', () => {
  test('is read and listed as it was saved, outlives an older app, and ends with an empty one', async () => {
    const rule = {
      ...{ year: 2026, months: [6, 7], minKm: 80, name: 'Pass', leftOut: [randomUUID()] },
      region: { south: 46, west: 9, north: 47.5, east: 12.5 },
    };
    const { id } = await rider.api.createCollection({ rule });
    expect((await read(id)).collection.rule).toEqual(rule);
    expect((await readList())[0].rule).toEqual(rule);

    // An app from before there were rules names none.
    expect((await save(id, { revision: 1, name: 'Renamed' })).status).toBe(200);
    expect((await read(id)).collection).toMatchObject({ name: 'Renamed', rule });

    expect((await save(id, { revision: 2, rule: {} })).status).toBe(200);
    expect((await read(id)).collection).not.toHaveProperty('rule');
    expect((await readList())[0]).not.toHaveProperty('rule');
  }, 60_000);

  test('is refused where its shape or size is wrong', async () => {
    const { id } = await rider.api.createCollection();

    for (const rule of [{ year: '2026' }, { country: 'IT' }, { minKm: 9, maxKm: 8 }]) {
      const refused = await save(id, { revision: 1, rule });
      expect(refused.status).toBe(400);
      expect(await refused.json()).toEqual({ error: 'errors.collectionInvalid' });
    }
    expect((await read(id)).collection.revision).toBe(1);
  }, 60_000);
});

describe('GET /api/me/export', () => {
  test('holds every collection as it is stored', async () => {
    const tourId = await rider.api.createTour({ name: 'Exported' });
    const plan = await rider.api.createPlan();
    const held = {
      ...{ tourIds: [tourId], planIds: [plan.id], itemOrder: [plan.id, tourId] },
      rule: { year: 2026, leftOut: [randomUUID()] },
    };
    const { id } = await rider.api.createCollection({ ...held, description: 'Mine' });

    const { collections } = await rider.api.readJson('/me/export');

    expect(collections).toEqual([
      {
        ...SAMPLE_COLLECTION,
        id,
        userId: rider.userId,
        schemaVersion: 8,
        description: 'Mine',
        ...held,
        recentSaveIds: [],
        revision: 1,
        createdAt: expect.stringMatching(ISO_TIMESTAMP_PATTERN),
        updatedAt: expect.stringMatching(ISO_TIMESTAMP_PATTERN),
      },
    ]);
  });
});

describe('DELETE /api/collections/{collectionId}', () => {
  test('removes the collection and none of its tours; afterwards every request answers 404', async () => {
    const tourId = await rider.api.createTour({ name: 'Stays' });
    const kept = await rider.api.createCollection({ name: 'Kept' });
    const { id } = await rider.api.createCollection({ tourIds: [tourId] });

    const deleted = await rider.api.request(`/collections/${id}`, { method: 'DELETE' });

    expect(deleted.status).toBe(204);
    expect((await readList()).map((row) => row.id)).toEqual([kept.id]);
    expect((await rider.api.readJson('/tours')).map((tour) => tour.id)).toEqual([tourId]);
    const afterwards = await Promise.all([
      rider.api.request(`/collections/${id}`),
      save(id, { revision: 1 }),
      rider.api.request(`/collections/${id}`, { method: 'DELETE' }),
    ]);
    for (const response of afterwards) {
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'errors.collectionNotFound' });
    }
  });
});
