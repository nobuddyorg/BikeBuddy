'use strict';

// The rest of e2eMockContract.test.js: trips, the routes of their days, and what finds hotels and roads.

const { getCollections } = require('../../src/GetCollections');
const { getCollection } = require('../../src/GetCollection');
const { createCollection } = require('../../src/CreateCollection');
const { updateCollection } = require('../../src/UpdateCollection');
const { deleteCollection } = require('../../src/DeleteCollection');
const { calculateDayRoute } = require('../../src/CalculateDayRoute');
const { findAlternatives } = require('../../src/FindAlternatives');
const { lookUpPlaces } = require('../../src/LookUpPlaces');
const { findReach } = require('../../src/FindReach');
const { createNominatimClient } = require('../../src/lib/nominatim');
const { toStays } = require('../../src/lib/nominatimStays');
const { toNearbyPlaces } = require('../../src/lib/overpassPlaces');
const { createRiderSlots } = require('../../src/lib/riderSlots');
const {
  fakeToursContainer,
  fakeCollectionsContainer,
  fakeCollectionRoutesContainer,
} = require('../fakes/cosmosContainer');
const { signedInAs, fixedClock } = require('../fakes/collaborators');
const { jsonRequest } = require('../fakes/jsonRequest');
const { riderStores } = require('../fakes/riderStores');
const { stretchBetween, heightAt } = require('../fixtures/stretches');
const { HOTELS_AROUND_MILTENBERG } = require('../fixtures/nominatimAnswers');
const VILLAGE = require('../fixtures/services/nominatim-town-village.json');

const USER_ID = 'u1';
const NEW = '88888888-8888-4888-8888-888888888888';
const MISSING = '99999999-9999-4999-8999-999999999999';
const SAVE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const RIDE = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', userId: USER_ID, name: 'Vosges' };
const LINE = {
  lineId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  points: [
    [49, 8],
    [49.1, 8.1],
    [49.2, 8],
  ],
  heights: [100, 180, 120],
};

let collectionMocks;
let responses;
let trips;
let tripMocks;
let lookBacks;
beforeAll(async () => {
  collectionMocks = await import('../../../e2e/fixtures/collection-api.ts');
  responses = await import('../../../e2e/fixtures/api-responses.ts');
  trips = await import('../../../e2e/fixtures/trips.ts');
  tripMocks = await import('../../../e2e/fixtures/trip-api.ts');
  lookBacks = await import('../../../e2e/fixtures/look-back-journeys.ts');
});

const everyTrip = () => [
  trips.WEEKEND,
  trips.PREPARED,
  trips.TWELVE_DAYS,
  trips.FOUR_WEEKS,
  trips.OVER_A_PASS,
  trips.OVER,
  lookBacks.RIDDEN_TRIP,
  lookBacks.PACED_TRIP,
];
const everyRide = () => [
  RIDE,
  ...[lookBacks.lookBackAccount(), lookBacks.pacedAccount()].flatMap(({ tours }) =>
    tours.map(({ id }) => ({ ...RIDE, id })),
  ),
];
const ALWAYS = { take: () => ({ allowed: true }) };
/** Half an hour from stop to stop, with a height at every kilometre. */
const oneLegPerStage = async ({ stops }) => [
  stops.slice(1).map((_, index) => {
    const stretch = stretchBetween({ fromKm: index * 30, toKm: (index + 1) * 30 });
    const heights = stretch.points.map((_point, km) => ({ km, elevation: heightAt(km) }));
    return { stretches: [{ ...stretch, heights }] };
  }),
];

/** What the browser receives: JSON drops undefined fields. */
const received = ({ status = 200, body, jsonBody = body }) => ({
  status,
  body: JSON.parse(JSON.stringify(jsonBody ?? null)),
});

/** The names and types in an answer whose figures are the mock's own; of a list, those of its first. */
function shapeOf(value) {
  if (Array.isArray(value)) return value.slice(0, 1).map(shapeOf);
  if (value === null || typeof value !== 'object') return typeof value;
  return Object.fromEntries(Object.entries(value).map(([name, inner]) => [name, shapeOf(inner)]));
}

/** An answer about a trip: everything but the figures of its routes as it is. */
function tripAnswer(response) {
  const { status, body } = received(response);
  if (!body?.routes) return { status, body };
  const routes = Object.fromEntries(
    body.routes.map(({ routeId, ...route }) => [routeId, shapeOf(route)]),
  );
  return { status, body: { ...body, routes } };
}

/** The same trips on both sides, the API's in its database. */
function bothSides() {
  const collections = fakeCollectionsContainer(
    everyTrip().map((trip) => ({ ...trip, userId: USER_ID, schemaVersion: 8 })),
  );
  const routes = fakeCollectionRoutesContainer();
  const shared = {
    ...riderStores({}).collaborators,
    authenticate: signedInAs(USER_ID),
    collectionsContainer: () => collections,
    collectionRoutesContainer: () => routes,
    toursContainer: () => fakeToursContainer(everyRide()),
    rateLimiter: ALWAYS,
    saveRateLimiter: ALWAYS,
    readRateLimiter: ALWAYS,
    planSlots: createRiderSlots(1),
    routing: { findRoutes: oneLegPerStage },
    now: fixedClock,
    warn: () => {},
  };
  const send = (handler) => (collectionId, sent) =>
    handler(
      jsonRequest(async () => sent, { params: { collectionId } }),
      shared,
    );
  const mock = collectionMocks.createCollectionApi({
    collections: [],
    trips: everyTrip(),
    tours: everyRide().map((ride) => ({ ...ride, images: [] })),
    now: fixedClock,
  });
  mock.forgetRoutes();
  return {
    handlers: {
      list: () => getCollections({}, shared),
      read: send(getCollection),
      create: (sent) => send(createCollection)(undefined, sent),
      save: send(updateCollection),
      remove: send(deleteCollection),
      route: send(calculateDayRoute),
    },
    mock,
  };
}

/** What the app sends of a stored trip. */
const ONLY_STORED = ['id', 'revision', 'recentSaveIds', 'createdAt', 'updatedAt'];
const bodyOf = (stored) =>
  Object.fromEntries(Object.entries(stored).filter(([name]) => !ONLY_STORED.includes(name)));
const saveOf = (trip, changes = {}) => ({
  saveId: SAVE,
  revision: 1,
  collection: { ...bodyOf(trip), ...changes },
});
const withDay = (trip, number, changes) => ({
  days: trip.days.with(number - 1, { ...trip.days[number - 1], ...changes }),
});

describe('trips', () => {
  it.each([
    ['GET of a trip', 200, (api) => api.read(trips.TWELVE_DAYS.id)],
    ['GET of a trip with rides', 200, (api) => api.read(lookBacks.RIDDEN_TRIP.id)],
    [
      'POST of days ridden to and fro',
      201,
      (api) => api.create({ ...bodyOf(lookBacks.PACED_TRIP), id: NEW }),
    ],
    ['POST', 201, (api) => api.create({ ...bodyOf(trips.TWELVE_DAYS), id: NEW })],
    ['POST of four weeks', 201, (api) => api.create({ ...bodyOf(trips.FOUR_WEEKS), id: NEW })],
    ['POST of a weekend', 201, (api) => api.create({ ...bodyOf(trips.WEEKEND), id: NEW })],
    ['POST of a pass', 201, (api) => api.create({ ...bodyOf(trips.OVER_A_PASS), id: NEW })],
    ['POST sent again', 201, (api) => api.create({ ...bodyOf(trips.OVER), id: trips.OVER.id })],
    [
      'PUT without a date',
      200,
      (api) => api.save(trips.WEEKEND.id, saveOf(trips.WEEKEND, { startDate: undefined })),
    ],
    [
      'PUT as a collection',
      400,
      (api) => {
        const stored = collectionMocks.mockCollection({ id: trips.WEEKEND.id, name: 'No trip' });
        return api.save(trips.WEEKEND.id, saveOf(stored));
      },
    ],
    [
      'PUT over a newer version',
      409,
      (api) => api.save(trips.WEEKEND.id, { ...saveOf(trips.WEEKEND), revision: 7 }),
    ],
    ['DELETE', 204, (api) => api.remove(trips.OVER.id)],
  ])('%s, and what is stored after it', async (_request, status, send) => {
    const { handlers, mock } = bothSides();

    const answer = tripAnswer(await send(handlers));

    expect(answer.status).toBe(status);
    expect(tripAnswer(send(mock))).toStrictEqual(answer);
    expect(received(mock.list())).toStrictEqual(received(await handlers.list()));
    for (const { id } of [...everyTrip(), { id: NEW }])
      expect(tripAnswer(mock.read(id))).toStrictEqual(tripAnswer(await handlers.read(id)));
  });

  it.each([
    ['a transfer day', { transfer: true, curvy: true }],
    ['a curvy day', { stops: [], curvy: true }],
    ['a curvy day with stops', { curvy: true }],
    ['a motorway at the start', { motorwayKm: 30 }],
    ['a motorway at the end', { motorwayKm: 30, motorwayAt: 'end' }],
    ['no motorway, wherever', { motorwayKm: 0, motorwayAt: 'end' }],
    ['tolls and ferries to avoid', { avoidTolls: true, avoidFerries: true }],
    ['a transfer without ferries', { transfer: true, avoidFerries: true }],
    ['closed roads in any order', { avoid: [48.5, 48.4].map((lat) => ({ lat, lon: 7.4 })) }],
    ['a day left out', { skipped: true }],
    ['a night at a place', { end: { kind: 'place', name: 'Camp', lat: 48.123456, lon: 7.4 } }],
    ['a line of its own', { stops: [], lineId: LINE.lineId }],
  ])('name the same routes with %s', async (_day, changes) => {
    const { handlers, mock } = bothSides();
    const send = (api) =>
      api.save(trips.WEEKEND.id, saveOf(trips.WEEKEND, withDay(trips.WEEKEND, 2, changes)));

    const answer = tripAnswer(await send(handlers));

    expect(answer.status).toBe(200);
    expect(tripAnswer(send(mock))).toStrictEqual(answer);
  });

  it('are ridden: rides of the account, ticks and stops left out', async () => {
    const { handlers, mock } = bothSides();
    const [first, second] = trips.WEEKEND.days[1].stops;
    const marks = { tourIds: [MISSING, RIDE.id], done: [first.id], skippedStops: [second.id] };
    const { id } = trips.WEEKEND;
    const send = (api) => api.save(id, saveOf(trips.WEEKEND, withDay(trips.WEEKEND, 2, marks)));

    expect(received(await send(handlers)).status).toBe(200);
    expect(send(mock).status).toBe(200);

    const read = tripAnswer(await handlers.read(id));
    expect(read.body.collection.days[1]).toMatchObject({ ...marks, tourIds: [RIDE.id] });
    expect(tripAnswer(mock.read(id))).toStrictEqual(read);
    expect(received(mock.list())).toStrictEqual(received(await handlers.list()));
  });

  it.each([
    ['kept where an older page knows none of them', {}],
    ['emptied where the rider has', { list: [], costs: { lines: [] }, papers: [] }],
  ])('have a list, costs and papers, %s', async (_what, after) => {
    const { handlers, mock } = bothSides();
    const { id, list, costs, papers, ...others } = trips.PREPARED;
    const older = saveOf({ ...others, ...after });

    expect((await handlers.save(id, older)).status).toBe(200);
    expect(mock.save(id, older).status).toBe(200);

    const read = tripAnswer(await handlers.read(id));
    expect(read.body.collection).toMatchObject({ list, costs, papers, ...after });
    expect(tripAnswer(mock.read(id))).toStrictEqual(read);
  });

  it('name the same route after a night on a ferry', async () => {
    const { handlers, mock } = bothSides();
    const [first, ...others] = trips.WEEKEND.stays;
    const wakeUpAt = { name: 'Harbour', lat: 48.9, lon: 7.9 };
    const send = (api) =>
      api.save(
        trips.WEEKEND.id,
        saveOf(trips.WEEKEND, { stays: [{ ...first, wakeUpAt }, ...others] }),
      );

    const answer = tripAnswer(await send(handlers));

    expect(answer.status).toBe(200);
    expect(tripAnswer(send(mock))).toStrictEqual(answer);
  });
});

describe('POST /api/v1/collections/{collectionId}/routes', () => {
  const dayId = (trip, number) => ({ dayId: trip.days[number - 1].id });
  const withLine = (api) =>
    api.save(
      trips.WEEKEND.id,
      saveOf(trips.WEEKEND, withDay(trips.WEEKEND, 2, { stops: [], lineId: LINE.lineId })),
    );

  it.each([
    ['a day', 200, (api) => api.route(trips.WEEKEND.id, dayId(trips.WEEKEND, 2))],
    ['a loop', 200, (api) => api.route(trips.TWELVE_DAYS.id, dayId(trips.TWELVE_DAYS, 4))],
    ['a line', 200, (api) => api.route(trips.WEEKEND.id, LINE)],
    ['a rest day', 400, (api) => api.route(trips.TWELVE_DAYS.id, dayId(trips.TWELVE_DAYS, 3))],
    [
      'a day without an end',
      400,
      (api) => api.route(trips.TWELVE_DAYS.id, dayId(trips.TWELVE_DAYS, 7)),
    ],
    ['a day of another trip', 404, (api) => api.route(trips.WEEKEND.id, dayId(trips.OVER, 1))],
    ['a missing trip', 404, (api) => api.route(MISSING, dayId(trips.WEEKEND, 1))],
  ])('of %s, and the trip after it', async (_what, status, send) => {
    const { handlers, mock } = bothSides();

    const { body, ...answer } = received(await send(handlers));

    expect(answer.status).toBe(status);
    const mocked = received(send(mock));
    expect(mocked).toMatchObject(answer);
    expect(mocked.body.routeId).toBe(body.routeId);
    expect(mocked.body.error).toBe(body.error);
    expect(shapeOf(mocked.body)).toStrictEqual(shapeOf(body));
    for (const { id } of everyTrip())
      expect(tripAnswer(mock.read(id))).toStrictEqual(tripAnswer(await handlers.read(id)));
  });

  it('of a day with a line, before and after that was sent', async () => {
    const { handlers, mock } = bothSides();
    const day = dayId(trips.WEEKEND, 2);
    await withLine(handlers);
    withLine(mock);

    const missing = received(await handlers.route(trips.WEEKEND.id, day));
    expect(missing.status).toBe(400);
    expect(received(mock.route(trips.WEEKEND.id, day))).toStrictEqual(missing);

    await handlers.route(trips.WEEKEND.id, LINE);
    mock.route(trips.WEEKEND.id, LINE);
    const { status, body } = received(await handlers.route(trips.WEEKEND.id, day));
    const mocked = received(mock.route(trips.WEEKEND.id, day));
    expect([mocked.status, mocked.body.routeId]).toEqual([status, body.routeId]);
    expect(shapeOf(mocked.body)).toStrictEqual(shapeOf(body));
  });
});

describe('what a trip looks up', () => {
  const shared = () => ({
    ...riderStores({}).collaborators,
    authenticate: signedInAs(USER_ID),
    toursContainer: () => fakeToursContainer([]),
    rateLimiter: ALWAYS,
    planSlots: createRiderSlots(1),
    now: fixedClock,
    warn: () => {},
  });

  it('hotels nearby, with what is known of each', async () => {
    const at = { lat: 48.0794, lon: 7.3585 };
    const [, atTheBridge] = HOTELS_AROUND_MILTENBERG;
    const response = await lookUpPlaces(
      jsonRequest(async () => ({ stays: true, at, language: 'en' })),
      { ...shared(), places: { findPlaces: async () => toStays([atTheBridge]) } },
    );

    const { status, body } = received(response);
    const [found] = responses.foundStays(at);
    expect(status).toBe(200);
    expect(shapeOf({ places: [found] })).toStrictEqual(shapeOf(body));
  });

  it('places on the way, with what is known of each', async () => {
    const at = { lat: 47.91, lon: 7.1 };
    const [found, unnamed] = responses.foundNearby('fuel', at);
    const { name, lat, lon, hours, phone, website } = found;
    const tags = { amenity: 'fuel', opening_hours: hours, phone, website };
    const elements = [
      { type: 'node', id: 1, lat, lon, tags: { ...tags, name } },
      { type: 'node', id: 2, lat: unnamed.lat, lon: unnamed.lon, tags: { amenity: 'fuel' } },
    ];
    const response = await lookUpPlaces(
      jsonRequest(async () => ({ kind: 'fuel', at })),
      {
        ...shared(),
        placesNearby: { findNearby: async () => toNearbyPlaces({ elements }, 'fuel') },
      },
    );

    expect(received(response)).toStrictEqual(
      received({ body: responses.nearbyAnswer([found, unnamed]) }),
    );
  });

  it('the town about a place', async () => {
    const at = { lat: 47.9, lon: 6.98 };
    const places = createNominatimClient({
      ...{ url: 'http://127.0.0.1:8002', userAgent: 'BikeBuddy' },
      fetchPlaces: async () => Response.json(VILLAGE),
      wait: (goOn) => goOn(),
    });
    const response = await lookUpPlaces(
      jsonRequest(async () => ({ town: true, at, language: 'en' })),
      { ...shared(), places },
    );

    const { status, body } = received(response);
    expect(status).toBe(200);
    expect(shapeOf(responses.placesAnswer([responses.foundTown(at)]))).toStrictEqual(shapeOf(body));
  });

  it('how far one gets from a hotel', async () => {
    const at = { lat: 47.91, lon: 7.1 };
    const mocked = received({ body: responses.reachAnswer(at, 54) });
    const response = await findReach(
      jsonRequest(async () => ({ at, minutes: 54 })),
      { ...shared(), routing: { findReach: async () => mocked.body.ring } },
    );

    expect(received(response)).toStrictEqual(mocked);
  });

  it('other roads between two places', async () => {
    const [from, to] = [
      { lat: 48.5, lon: 7.4 },
      { lat: 48.1, lon: 7.4 },
    ];
    const response = await findAlternatives(
      jsonRequest(async () => ({ from, to, motorways: false })),
      { ...shared(), routing: { findRoutes: oneLegPerStage } },
    );

    const { status, body } = received(response);
    const mocked = responses.alternativesAnswer([tripMocks.mockRoad(from, to, 3)]);
    expect(status).toBe(200);
    expect(shapeOf(received({ body: mocked }).body)).toStrictEqual(shapeOf(body));
  });
});
