'use strict';

const { randomUUID } = require('node:crypto');
const { ISO_TIMESTAMP_PATTERN, SAMPLE_COLLECTION, SAMPLE_TRIP } = require('./api');
const { connectHarness } = require('./harness');
const { blobNameOf } = require('./views');
const { geotaggedJpeg } = require('../fixtures/jpegs');
const {
  PLANNED_KM,
  OUTAGE_STOPS,
  UNREACHABLE_STOPS,
  PASS_DETOUR_KM,
  OVER_THE_PASS,
  UP_THE_PASS,
} = require('./routingStub');
const { heightAt, stopAt } = require('../fixtures/stretches');

const [WAY_THERE, WAY_HOME] = SAMPLE_TRIP.days;
const refusal = (key) => ({ error: `errors.${key}` });

let harness;
let jpeg;
let rider;

beforeAll(async () => {
  harness = await connectHarness();
  jpeg = await geotaggedJpeg();
});

// A rider per test: each starts without trips and routes.
beforeEach(() => {
  rider = harness.newUser();
});

afterEach(async () => {
  await rider.api.deleteAccount();
});

const read = (id) => rider.api.readJson(`/collections/${id}`);
const exportedRoutes = async () => (await rider.api.readJson('/me/export')).collectionRoutes;
const save = (id, { revision, ...changes }) =>
  rider.api.sendJson(`/collections/${id}`, {
    method: 'PUT',
    body: { saveId: randomUUID(), revision, collection: { ...SAMPLE_TRIP, ...changes } },
  });

describe('a trip', () => {
  test('is read back whole, listed without its days, and names a route for each of them', async () => {
    const id = randomUUID();

    const created = await rider.api.createTrip({ id });

    expect(created).toEqual({
      id,
      revision: 1,
      updatedAt: expect.stringMatching(ISO_TIMESTAMP_PATTERN),
      dayRoutes: [WAY_THERE, WAY_HOME].map((day) => ({
        dayId: day.id,
        routeId: expect.stringMatching(/^[0-9a-f]{64}$/),
      })),
    });
    const { updatedAt, dayRoutes } = created;
    expect(await read(id)).toEqual({
      collection: { ...SAMPLE_TRIP, id, revision: 1, createdAt: updatedAt, updatedAt },
      dayRoutes,
      routes: [],
    });
    expect((await rider.api.readJson('/collections')).collections).toEqual([
      {
        id,
        kind: 'trip',
        name: SAMPLE_TRIP.name,
        startDate: SAMPLE_TRIP.startDate,
        dayCount: 2,
        ridesByDay: [[], []],
        places: ['Home', 'Integration Hotel'],
        tourCount: 0,
        tourIds: [],
        updatedAt,
      },
    ]);
  });

  test('is saved from the revision it was read at, and never as a collection', async () => {
    const { id } = await rider.api.createTrip();

    const saved = await save(id, { revision: 1, days: [WAY_THERE] });
    const stale = await save(id, { revision: 1 });
    const asCollection = await rider.api.sendJson(`/collections/${id}`, {
      method: 'PUT',
      body: { saveId: randomUUID(), revision: 2, collection: SAMPLE_COLLECTION },
    });

    expect(saved.status).toBe(200);
    expect((await saved.json()).dayRoutes).toHaveLength(1);
    expect(stale.status).toBe(409);
    expect(asCollection.status).toBe(400);
    expect((await read(id)).collection).toMatchObject({ kind: 'trip', revision: 2 });
  });

  test("shows the caller's own rides on a day, until they are deleted, and nobody else's", async () => {
    const other = harness.newUser();
    const [kept, deleted, foreign] = await Promise.all([
      rider.api.createTour({ name: 'Day one' }),
      rider.api.createTour({ name: 'Day one, too' }),
      other.api.createTour({ name: 'Not yours' }),
    ]);
    const { id } = await rider.api.createTrip();
    const marks = { done: [randomUUID()], skippedStops: [randomUUID()] };
    const ridden = { ...WAY_THERE, ...marks, tourIds: [deleted, foreign, kept] };

    const saved = await save(id, { revision: 1, days: [ridden, WAY_HOME] });
    await rider.api.request(`/tours/${deleted}`, { method: 'DELETE' });
    const { days } = (await read(id)).collection;
    await other.api.deleteAccount();

    expect(saved.status).toBe(200);
    expect(days).toEqual([{ ...ridden, tourIds: [kept] }, WAY_HOME]);
  });

  test('is listed and exported with its rides, a ride on one day only', async () => {
    const { id } = await rider.api.createTrip();
    const tourIds = [randomUUID()];
    const ridden = [{ ...WAY_THERE, tourIds }, WAY_HOME];

    const saved = await save(id, { revision: 1, days: ridden });
    const onTwoDays = await save(id, {
      revision: 2,
      days: ridden.map((day) => ({ ...day, tourIds })),
    });

    expect([saved.status, onTwoDays.status]).toEqual([200, 400]);
    const [row] = (await rider.api.readJson('/collections')).collections;
    expect(row).toMatchObject({ id, tourCount: 1, tourIds });
    const { collections } = await rider.api.readJson('/me/export');
    expect(collections[0].days).toEqual(ridden);
  });

  test('shows a photo of its rides, the one that was chosen, also after a save by an older app', async () => {
    const tourId = await rider.api.createTour({ name: 'Day one' });
    const first = await rider.api.addPhoto({ tourId, jpeg });
    const second = await rider.api.addPhoto({ tourId, jpeg });
    const days = [{ ...WAY_THERE, tourIds: [tourId] }, WAY_HOME];
    const { id } = await rider.api.createTrip({ days });
    const shownPhoto = async () =>
      blobNameOf((await rider.api.readJson('/collections')).collections[0].coverUrl);
    const thumbnailOf = (photo) => `${rider.userId}/${tourId}/${photo.id}_thumb.jpg`;

    expect([first, second].map(thumbnailOf)).toContain(await shownPhoto());
    for (const [index, photo] of [second, first].entries()) {
      const cover = { tourId, imageId: photo.id };
      const revision = 1 + 2 * index;
      expect((await save(id, { revision, days, cover })).status).toBe(200);
      expect((await save(id, { revision: revision + 1, days })).status).toBe(200);
      expect((await read(id)).collection.cover).toEqual(cover);
      expect(await shownPhoto()).toBe(thumbnailOf(photo));
    }
  }, 60_000);

  test('keeps its list, costs and papers from an older app, exports them, and loses them when emptied', async () => {
    const helpers = {
      list: [{ id: randomUUID(), text: 'Rain gear', group: 'Bags', done: true }],
      costs: { people: 2, lines: [{ id: randomUUID(), name: 'Toll' }] },
      papers: [{ id: randomUUID(), name: 'Ticket', url: 'https://tickets.example/1' }],
    };
    const { id } = await rider.api.createTrip(helpers);

    const older = await save(id, { revision: 1, name: 'Renamed' });
    expect(older.status).toBe(200);
    expect((await read(id)).collection).toMatchObject({ name: 'Renamed', ...helpers });
    const { collections } = await rider.api.readJson('/me/export');
    expect(collections[0]).toMatchObject({ schemaVersion: 9, ...helpers });

    const emptied = { list: [], costs: { lines: [] }, papers: [] };
    expect((await save(id, { revision: 2, ...emptied })).status).toBe(200);
    expect((await read(id)).collection).toMatchObject(emptied);
    const [paper] = helpers.papers;
    const unsafe = { papers: [{ ...paper, url: 'http://tickets.example/1' }] };
    expect((await save(id, { revision: 3, ...unsafe })).status).toBe(400);
  }, 60_000);

  test('with a text cut within an emoji is stored, though the database takes no half one', async () => {
    const { id } = await rider.api.createTrip({ name: 'Alps 🏍'.slice(0, -1) });

    expect((await read(id)).collection.name).toBe('Alps \ufffd');
  });

  test('with a night at a hotel it has not answers 400 and is not stored', async () => {
    const response = await rider.api.sendJson('/collections', {
      method: 'POST',
      body: { ...SAMPLE_TRIP, id: randomUUID(), stays: [] },
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual(refusal('collectionInvalid'));
    expect((await rider.api.readJson('/collections')).collections).toEqual([]);
  });
});

describe('POST /api/collections/{collectionId}/routes', () => {
  test('calculates a day once: it is stored, answered again and read with the trip', async () => {
    const { id, dayRoutes } = await rider.api.createTrip();

    const route = await rider.api.createRoute(id, { dayId: WAY_THERE.id });
    const again = await rider.api.createRoute(id, { dayId: WAY_THERE.id });

    const { points, ...summary } = route;
    expect(route).toMatchObject({
      routeId: dayRoutes[0].routeId,
      withinMotorwayLimit: true,
      hasToll: true,
      hasFerry: false,
    });
    expect(route.distanceKm).toBeCloseTo(PLANNED_KM, 1);
    expect(route.motorwayKm).toBeGreaterThan(0);
    expect(route.motorwayKm).toBeLessThanOrEqual(SAMPLE_TRIP.defaults.motorwayKm);
    expect(route.profile[0]).toEqual([0, Math.round(heightAt(5600))]);
    expect(route.checkpoints.map(({ pointIndex }) => pointIndex)).toEqual([0, points.length - 1]);
    expect(again).toEqual(route);
    expect((await read(id)).routes).toEqual([summary]);
    expect(await exportedRoutes()).toHaveLength(1);
  });

  test('of several requests for one day at once, all get a route and one is stored', async () => {
    const { id } = await rider.api.createTrip();

    const responses = await Promise.all(
      [1, 2, 3].map(() => rider.api.askForRoute(id, { dayId: WAY_THERE.id })),
    );

    // One calculation at a time for a rider; the others may find it stored, or have to wait.
    const statuses = responses.map(({ status }) => status);
    expect(statuses).toContain(200);
    for (const status of statuses) expect([200, 429]).toContain(status);
    expect(await exportedRoutes()).toHaveLength(1);
  });

  test('a copy of the trip takes its routes over, and they stay when the first is deleted', async () => {
    const first = await rider.api.createTrip();
    const route = await rider.api.createRoute(first.id, { dayId: WAY_HOME.id });
    const copy = await rider.api.createTrip({ name: 'Copy' });

    expect(await rider.api.createRoute(copy.id, { dayId: WAY_HOME.id })).toEqual(route);
    expect(await exportedRoutes()).toHaveLength(2);
    const deleted = await rider.api.request(`/collections/${first.id}`, { method: 'DELETE' });

    expect(deleted.status).toBe(204);
    expect((await exportedRoutes()).map(({ collectionId }) => collectionId)).toEqual([copy.id]);
    expect((await read(copy.id)).routes).toHaveLength(1);
  });

  test('a day over stops ends with its motorway and passes them all', async () => {
    const stops = [5611, 5631].map((km) => ({ id: randomUUID(), name: '', ...stopAt(km) }));
    const trip = await rider.api.createTrip({
      days: [WAY_THERE, { ...WAY_HOME, stops: stops.toReversed() }],
    });

    const route = await rider.api.createRoute(trip.id, { dayId: WAY_HOME.id });

    expect(route.checkpoints).toHaveLength(4);
    expect(route.withinMotorwayLimit).toBe(true);
    expect(route.motorwayKm).toBeGreaterThan(0);
    expect(route.motorwayKm).toBeLessThanOrEqual(SAMPLE_TRIP.defaults.motorwayKm);
  });

  test("a rider's own line is stored as it is, for a day that names it", async () => {
    const lineId = randomUUID();
    const { id, dayRoutes } = await rider.api.createTrip({ days: [{ ...WAY_THERE, lineId }] });
    const day = { dayId: WAY_THERE.id };
    const missing = await rider.api.askForRoute(id, day);
    const line = {
      lineId,
      points: [
        [50, 8],
        [50.1, 8.1],
      ],
      heights: [100, 220],
    };

    const stored = await rider.api.createRoute(id, line);

    expect(missing.status).toBe(400);
    expect(await missing.json()).toEqual(refusal('dayLineMissing'));
    expect(stored).toMatchObject({
      routeId: dayRoutes[0].routeId,
      isLine: true,
      points: line.points,
      climbMetres: 120,
    });
    expect(await rider.api.createRoute(id, day)).toEqual(stored);
  });

  test.each([
    ['a day the trip has not', { dayId: randomUUID() }, 404, 'dayNotFound'],
    ['a day with an open end', { dayId: WAY_HOME.id }, 400, 'dayIncomplete'],
    ['anything beside the day', { dayId: WAY_THERE.id, distanceKm: 1 }, 400, 'collectionInvalid'],
  ])('refuses %s', async (_title, body, status, key) => {
    const { id } = await rider.api.createTrip({
      days: [WAY_THERE, { ...WAY_HOME, end: { kind: 'open' } }],
    });

    const response = await rider.api.askForRoute(id, body);

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual(refusal(key));
    expect(await exportedRoutes()).toEqual([]);
  });

  test.each([
    ['no road leads to its end', UNREACHABLE_STOPS[1], 400, 'routeNotFound'],
    ['the routing server is down', OUTAGE_STOPS[1], 503, 'routingUnavailable'],
  ])('stores nothing when %s', async (_title, position, status, key) => {
    const end = { kind: 'place', name: '', ...position };
    const { id } = await rider.api.createTrip({ days: [{ ...WAY_THERE, end }] });

    const response = await rider.api.askForRoute(id, { dayId: WAY_THERE.id });

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual(refusal(key));
    expect(await exportedRoutes()).toEqual([]);
  });

  test('answers 404 for a collection, which has no days', async () => {
    const { id } = await rider.api.createCollection();

    const response = await rider.api.askForRoute(id, { dayId: WAY_THERE.id });

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual(refusal('collectionNotFound'));
  });
});

describe('POST /api/collections/{collectionId}/closures', () => {
  const JANUARY = '2027-01-15';
  const askForClosures = (id, body = { dayId: WAY_THERE.id }) =>
    rider.api.sendJson(`/collections/${id}/closures`, { method: 'POST', body });

  /** A trip of one day between two places, with its route. */
  async function rideBetween([from, to], startDate) {
    const { id } = await rider.api.createTrip({
      startDate,
      start: { name: '', ...from },
      days: [{ ...WAY_THERE, motorwayKm: 0, end: { kind: 'place', name: '', ...to } }],
    });
    const route = await rider.api.createRoute(id, { dayId: WAY_THERE.id });
    expect(route.hasTimeRestrictions).toBe(true);
    return id;
  }

  test('finds a pass that is closed in winter, on the date that is stored', async () => {
    const id = await rideBetween(OVER_THE_PASS, JANUARY);

    const response = await askForClosures(id);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      closed: true,
      at: { lat: expect.any(Number), lon: expect.any(Number) },
      detourKm: PASS_DETOUR_KM,
      detourSeconds: 0,
    });
    expect(await exportedRoutes()).toHaveLength(1);
  });

  test('says that no way leads to a hotel upon it, and knows of nothing in July', async () => {
    const winter = await askForClosures(await rideBetween(UP_THE_PASS, JANUARY));
    const summer = await askForClosures(await rideBetween(UP_THE_PASS, '2027-07-15'));

    expect(await winter.json()).toEqual({
      closed: true,
      at: { lat: expect.any(Number), lon: expect.any(Number) },
    });
    expect(await summer.json()).toEqual({ closed: false });
  });

  test('checks nothing before the route of the day is there', async () => {
    const { id } = await rider.api.createTrip();

    const response = await askForClosures(id);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ closed: false, unchecked: true });
  });

  test.each([
    ['a day the trip has not', { dayId: randomUUID() }, 404, 'dayNotFound'],
    ['a day without a date', undefined, 400, 'dayUndated'],
    ['a date of its own', { dayId: WAY_THERE.id, date: JANUARY }, 400, 'collectionInvalid'],
  ])('refuses %s', async (_title, body, status, key) => {
    const { id } = await rider.api.createTrip({ startDate: undefined });

    const response = await askForClosures(id, body);

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual(refusal(key));
  });
});
