'use strict';

const { checkDayClosures } = require('./index');
const { newDayRouteDocument } = require('../lib/dayRoute');
const { createRateLimiter } = require('../lib/rateLimit');
const { createRiderSlots } = require('../lib/riderSlots');
const { dayRoutesOf } = require('../lib/routeFingerprint');
const { NoRouteError, RoutingUnavailableError } = require('../lib/valhalla');
const {
  fakeCollectionsContainer,
  fakeCollectionRoutesContainer,
} = require('../../test/fakes/cosmosContainer');
const { riderStores, fullHouse, RIDERS_FULL } = require('../../test/fakes/riderStores');
const { signedInAs, signedOut, fixedClock, NOW } = require('../../test/fakes/collaborators');
const { jsonRequest } = require('../../test/fakes/jsonRequest');
const { collectionDocument, COLLECTION_ID } = require('../../test/fixtures/collections');
const {
  DAY_IDS,
  DAY_ROUTE,
  TRIP_BODY,
  TRIP_DAYS,
  TRIP_ID,
  TRIP_LINE_ID,
  tripDocument,
} = require('../../test/fixtures/trips');

const FOREIGN_TRIP_ID = '99999999-9999-4999-8999-999999999999';
const UNKNOWN_ID = '88888888-8888-4888-8888-888888888888';
const LINE_DAY_ID = '66666666-6666-4666-8666-666666666666';
const LINE_DAY = {
  ...TRIP_BODY.days[4],
  ...{ id: LINE_DAY_ID, lineId: TRIP_LINE_ID, stops: [] },
};
const TRIP = tripDocument({ days: [...TRIP_BODY.days, LINE_DAY] });
const WISH = { dayId: DAY_IDS.d2 };
const { places: PLACES } = TRIP_DAYS[1].wish;
const ROAD = PLACES.map(({ lat, lon }) => [lat, lon]);
const TIMED_ROUTE = { ...DAY_ROUTE, hasTimeRestrictions: true, points: ROAD };

const rideOf = (stretch) => [
  [
    {
      stretches: [
        {
          ...{ motorway: false, toll: false, ferry: false, timeRestricted: true, heights: [] },
          ...{ km: 150, seconds: 9000, points: ROAD, ...stretch },
        },
      ],
    },
  ],
];
const ROUND_IT = rideOf({
  km: 190.2,
  seconds: 12_000,
  points: ROAD.map(([lat, lon]) => [lat, lon + 1]),
});
const roundInTime = async ({ departAt }) => (departAt ? ROUND_IT : rideOf());
const failingWith = (failure) => async () => {
  throw failure;
};

/** Every day of the trip has this route, unless none is stored. */
function setUp({
  authenticate = signedInAs('u1'),
  users,
  trip = TRIP,
  route = TIMED_ROUTE,
  routeOwner = 'u1',
  isStored = true,
  capacity = 10,
  answer = roundInTime,
} = {}) {
  const collections = fakeCollectionsContainer([
    trip,
    collectionDocument(),
    tripDocument({ id: FOREIGN_TRIP_ID, userId: 'u2' }),
  ]);
  const items = dayRoutesOf(trip).map(({ routeId }) =>
    newDayRouteDocument({
      ...{ userId: routeOwner, collectionId: TRIP_ID, fingerprint: routeId },
      ...{ route, createdAt: NOW },
    }),
  );
  const stored = fakeCollectionRoutesContainer(isStored ? items : []);
  const findRoutes = vi.fn(answer);
  const warn = vi.fn();
  const rateLimiter = createRateLimiter({ capacity, refillIntervalMs: 12_000 });
  const planSlots = createRiderSlots(1);
  const { collaborators } = riderStores({ users });
  const run = (body = WISH, collectionId = TRIP_ID) =>
    checkDayClosures(
      jsonRequest(async () => body, { params: { collectionId } }),
      {
        ...collaborators,
        authenticate,
        collectionsContainer: () => collections,
        collectionRoutesContainer: () => stored,
        rateLimiter,
        planSlots,
        routing: { findRoutes },
        now: fixedClock,
        warn,
      },
    );
  return { collections, stored, findRoutes, warn, run };
}
const refusal = (status, key) => ({ status, jsonBody: { error: `errors.${key}` } });
const NOT_CHECKED = { status: 200, jsonBody: { closed: false, unchecked: true } };

describe('POST /api/collections/{collectionId}/closures', () => {
  it('answers a road that is closed on the day, with the way round it', async () => {
    const { findRoutes, stored, run } = setUp();

    expect(await run()).toEqual({
      status: 200,
      jsonBody: {
        closed: true,
        at: { lat: expect.any(Number), lon: expect.any(Number) },
        detourKm: 40.2,
        detourSeconds: 3000,
      },
    });
    expect(findRoutes.mock.calls.map(([{ stops }]) => stops)).toEqual([PLACES, PLACES]);
    expect(stored.calls.map(({ operation }) => operation)).toEqual(['read']);
  });

  it.each([
    ['the time of the trip', {}, '2027-06-04T09:00'],
    ['its own time', { departMinute: 8 * 60 + 5 }, '2027-06-04T08:05'],
    ['its own time after midnight', { departMinute: 0 }, '2027-06-04T00:00'],
  ])('asks for the date of the day and %s', async (_title, changes, departAt) => {
    const days = TRIP_BODY.days.map((day) =>
      day.id === DAY_IDS.d2 ? { ...day, ...changes } : day,
    );
    const { findRoutes, run } = setUp({ trip: tripDocument({ days }) });
    await run();

    expect(findRoutes.mock.calls.map(([request]) => request.departAt)).toEqual([
      undefined,
      departAt,
    ]);
  });

  it('asks nobody about a route whose roads are always open, and uses up no token', async () => {
    const { findRoutes, run } = setUp({ route: DAY_ROUTE, capacity: 0 });

    expect(await run()).toEqual({ status: 200, jsonBody: { closed: false } });
    expect(findRoutes).not.toHaveBeenCalled();
  });

  it.each([
    ['a route that is not calculated yet', { isStored: false }, WISH],
    ["another rider's route", { routeOwner: 'u2' }, WISH],
    [
      "the rider's own line",
      { route: { ...DAY_ROUTE, isLine: true, hasTimeRestrictions: undefined } },
      { dayId: LINE_DAY_ID },
    ],
  ])('says that it cannot check %s', async (_title, options, body) => {
    const { findRoutes, run } = setUp({ capacity: 0, ...options });

    expect(await run(body)).toEqual(NOT_CHECKED);
    expect(findRoutes).not.toHaveBeenCalled();
  });

  it.each([
    ['a day the trip has not', { dayId: UNKNOWN_ID }, 404, 'dayNotFound'],
    ['a day of rest', { dayId: DAY_IDS.d3 }, 400, 'dayIncomplete'],
    ['anything beside the day', { ...WISH, date: '2027-01-01' }, 400, 'collectionInvalid'],
    ['a day that is no id', { dayId: 'second' }, 400, 'collectionInvalid'],
  ])('refuses %s, asking no routing server', async (_title, body, status, key) => {
    const { findRoutes, run } = setUp();

    expect(await run(body)).toEqual(refusal(status, key));
    expect(findRoutes).not.toHaveBeenCalled();
  });

  it('refuses a day without a date, asking no routing server', async () => {
    const { findRoutes, run } = setUp({ trip: tripDocument({ startDate: undefined }) });

    expect(await run()).toEqual(refusal(400, 'dayUndated'));
    expect(await run({ dayId: UNKNOWN_ID })).toEqual(refusal(404, 'dayNotFound'));
    expect(findRoutes).not.toHaveBeenCalled();
  });

  it.each([
    ["another rider's trip", FOREIGN_TRIP_ID],
    ['a collection, which has no days', COLLECTION_ID],
  ])('answers 404 for %s', async (_title, collectionId) => {
    expect(await setUp().run(WISH, collectionId)).toEqual(refusal(404, 'collectionNotFound'));
  });

  it('refuses whoever is not signed in or not let in', async () => {
    const [nobody, waiting] = [setUp({ authenticate: signedOut }), setUp({ users: fullHouse() })];

    expect(await nobody.run()).toEqual(refusal(401, 'unauthorized'));
    expect(await waiting.run()).toEqual(RIDERS_FULL);
    expect(nobody.findRoutes).not.toHaveBeenCalled();
    expect(waiting.findRoutes).not.toHaveBeenCalled();
  });

  it('shares the rate of the planner, and one calculation at a time', async () => {
    const { run } = setUp({ capacity: 1 });
    const [first, second] = await Promise.all([run(), run()]);

    expect(first.status).toBe(200);
    expect(second).toMatchObject({
      ...refusal(429, 'routeRateLimited'),
      headers: { 'Retry-After': '5' },
    });
    expect(await run()).toMatchObject(refusal(429, 'routeRateLimited'));
  });

  it('answers where there is no road at all, and logs an outage', async () => {
    const outage = new RoutingUnavailableError('the routing server answered 502');
    const lost = setUp({ answer: failingWith(new NoRouteError('error 442')) });
    const down = setUp({ answer: failingWith(outage) });

    expect(await lost.run()).toEqual(refusal(400, 'routeNotFound'));
    expect(await down.run()).toMatchObject(refusal(503, 'routingUnavailable'));
    expect(down.warn).toHaveBeenCalledWith(outage);
  });
});
