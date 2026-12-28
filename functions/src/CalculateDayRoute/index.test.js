'use strict';

const { calculateDayRoute, wantedRouteSchema } = require('./index');
const { newDayRouteDocument } = require('../lib/dayRoute');
const { createRateLimiter } = require('../lib/rateLimit');
const { createRiderSlots } = require('../lib/riderSlots');
const { lineFingerprint, dayRoutesOf } = require('../lib/routeFingerprint');
const { NoRouteError, RoutingUnavailableError } = require('../lib/valhalla');
const {
  fakeCollectionsContainer,
  fakeCollectionRoutesContainer,
} = require('../../test/fakes/cosmosContainer');
const { riderStores, fullHouse, RIDERS_FULL } = require('../../test/fakes/riderStores');
const { signedInAs, signedOut, fixedClock, NOW } = require('../../test/fakes/collaborators');
const { jsonRequest } = require('../../test/fakes/jsonRequest');
const { stretchBetween } = require('../../test/fixtures/stretches');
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
const COPY_ID = '88888888-8888-4888-8888-888888888888';
const OPEN_DAY_ID = '77777777-7777-4777-8777-777777777777';
const LINE_DAY_ID = '66666666-6666-4666-8666-666666666666';
const TRIP = tripDocument({
  days: [
    ...TRIP_BODY.days,
    { ...TRIP_BODY.days[2], id: OPEN_DAY_ID, end: { kind: 'open' } },
    { ...TRIP_BODY.days[2], id: LINE_DAY_ID, lineId: TRIP_LINE_ID, end: { kind: 'open' } },
  ],
});
const LINE = {
  lineId: TRIP_LINE_ID,
  points: [
    [50, 8],
    [50.1, 8],
  ],
  heights: [100, 180],
};
// Without a motorway, so that one answer of the routing server makes it.
const WISH = { dayId: DAY_IDS.d2 };
const WISH_ROUTE_ID = dayRoutesOf(TRIP).find(({ dayId }) => dayId === DAY_IDS.d2).routeId;
const PLACES = TRIP_DAYS[1].wish.places;

const routeItem = (
  fingerprint,
  { userId = 'u1', collectionId = TRIP_ID, createdAt = NOW, route = DAY_ROUTE } = {},
) => newDayRouteDocument({ userId, collectionId, fingerprint, route, createdAt });
const newRoutes = (count) => Array.from({ length: count }, (_, index) => routeItem(`r${index}`));
const oneLegPerStage = async ({ stops }) => [
  stops.slice(1).map((_, index) => ({
    stretches: [stretchBetween({ fromKm: index * 30, toKm: (index + 1) * 30 })],
  })),
];

function setUp({
  authenticate = signedInAs('u1'),
  users,
  routes = [],
  trips = [TRIP],
  capacity = 10,
  saveCapacity = 10,
  readCapacity = 10,
  answer = oneLegPerStage,
} = {}) {
  const collections = fakeCollectionsContainer([
    ...trips,
    collectionDocument(),
    tripDocument({ id: FOREIGN_TRIP_ID, userId: 'u2' }),
  ]);
  const stored = fakeCollectionRoutesContainer(routes);
  const findRoutes = vi.fn(answer);
  const warn = vi.fn();
  const planSlots = createRiderSlots(1);
  const limiterOf = (size) => createRateLimiter({ capacity: size, refillIntervalMs: 12_000 });
  const [rateLimiter, saveRateLimiter] = [limiterOf(capacity), limiterOf(saveCapacity)];
  const readRateLimiter = limiterOf(readCapacity);
  const { collaborators } = riderStores({ users });
  const run = (body = WISH, collectionId = TRIP_ID) =>
    calculateDayRoute(
      jsonRequest(async () => body, { params: { collectionId } }),
      {
        ...collaborators,
        authenticate,
        collectionsContainer: () => collections,
        collectionRoutesContainer: () => stored,
        rateLimiter,
        saveRateLimiter,
        readRateLimiter,
        planSlots,
        routing: { findRoutes },
        now: fixedClock,
        warn,
      },
    );
  const written = () => stored.calls.filter(({ operation }) => operation === 'create');
  return { collections, stored, findRoutes, warn, run, written };
}
const refusal = (status, key) => ({ status, jsonBody: { error: `errors.${key}` } });

describe('POST /api/collections/{collectionId}/routes', () => {
  describe('for a day of the trip', () => {
    it('calculates its route from the stored trip, stores and answers it', async () => {
      const { stored, findRoutes, run } = setUp();

      const { status, jsonBody } = await run();

      expect(status).toBe(200);
      expect(jsonBody).toMatchObject({ routeId: WISH_ROUTE_ID, distanceKm: 90, hasToll: false });
      expect(jsonBody.checkpoints).toHaveLength(4);
      expect(jsonBody).not.toHaveProperty('userId');
      expect(findRoutes.mock.calls.map(([{ stops }]) => stops)).toEqual([PLACES]);
      const { routeId, ...route } = jsonBody;
      expect(stored.stored(`${TRIP_ID}_${routeId}`, 'u1')).toMatchObject({
        userId: 'u1',
        collectionId: TRIP_ID,
        fingerprint: routeId,
        createdAt: NOW.toISOString(),
        ...route,
      });
    });

    it('answers what is stored without asking anybody or using up a token', async () => {
      const { findRoutes, run, written } = setUp({
        routes: [routeItem(WISH_ROUTE_ID)],
        capacity: 1,
        saveCapacity: 1,
      });

      const answers = [await run(), await run()];

      for (const answer of answers) {
        expect(answer).toStrictEqual({
          status: 200,
          jsonBody: { routeId: WISH_ROUTE_ID, ...DAY_ROUTE },
        });
      }
      expect(findRoutes).not.toHaveBeenCalled();
      expect(written()).toEqual([]);
    });

    describe('with a toll, stored before it was kept where that is', () => {
      const older = Object.entries(DAY_ROUTE).filter(
        ([field]) => !['tolls', 'ferries'].includes(field),
      );
      const route = { ...Object.fromEntries(older), hasToll: true };
      const asItWas = { status: 200, jsonBody: { routeId: WISH_ROUTE_ID, ...route } };
      const setUpOlder = (options) =>
        setUp({ routes: [routeItem(WISH_ROUTE_ID, { route })], ...options });

      it('calculates it once more, in the place of the old one', async () => {
        const { findRoutes, run, stored } = setUpOlder();

        const { status, jsonBody } = await run();

        expect(status).toBe(200);
        expect(jsonBody).toMatchObject({ routeId: WISH_ROUTE_ID, distanceKm: 90, tolls: [] });
        expect(stored.all()).toHaveLength(1);
        expect(await run()).toEqual({ status, jsonBody });
        expect(findRoutes).toHaveBeenCalledTimes(1);
      });

      it.each([
        ['the routing server is down', new RoutingUnavailableError('502')],
        ['there is no road any more', new NoRouteError('442')],
      ])('answers it as it was while %s', async (_title, failure) => {
        const { run, stored } = setUpOlder({
          answer: async () => {
            throw failure;
          },
        });

        expect(await run()).toStrictEqual(asItWas);
        expect(stored.all()).toHaveLength(1);
      });

      it('answers it as it was once the trip is gone, and keeps nothing', async () => {
        const { collections, run, stored } = setUpOlder({
          answer: async (request) => {
            await collections.item(TRIP_ID, 'u1').delete();
            return oneLegPerStage(request);
          },
        });

        expect(await run()).toStrictEqual(asItWas);
        expect(stored.all()).toEqual([]);
      });
    });

    it('takes it from another trip of the rider, such as the one this is a copy of', async () => {
      const { stored, findRoutes, run } = setUp({
        routes: [routeItem(WISH_ROUTE_ID, { collectionId: COPY_ID })],
      });

      const { status, jsonBody } = await run();

      expect([status, jsonBody.routeId, jsonBody.distanceKm]).toEqual([200, WISH_ROUTE_ID, 152.4]);
      expect(findRoutes).not.toHaveBeenCalled();
      expect(stored.stored(`${TRIP_ID}_${WISH_ROUTE_ID}`, 'u1')).toMatchObject(DAY_ROUTE);
    });

    it("never takes another rider's", async () => {
      const { findRoutes, run } = setUp({ routes: [routeItem(WISH_ROUTE_ID, { userId: 'u2' })] });

      expect((await run()).jsonBody.distanceKm).toBe(90);
      expect(findRoutes).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['a day the trip has not', { dayId: COPY_ID }, 404, 'dayNotFound'],
      ['a day of rest', { dayId: DAY_IDS.d3 }, 400, 'dayIncomplete'],
      ['a day with an open end', { dayId: OPEN_DAY_ID }, 400, 'dayIncomplete'],
      ['a day whose line nobody sent', { dayId: LINE_DAY_ID }, 400, 'dayLineMissing'],
    ])('refuses %s, asking no routing server', async (_title, body, status, key) => {
      const { findRoutes, run, written } = setUp();

      expect(await run(body)).toEqual(refusal(status, key));
      expect(findRoutes).not.toHaveBeenCalled();
      expect(written()).toEqual([]);
    });

    it('answers over the rate the planner shares, storing nothing', async () => {
      const { run, written } = setUp({ capacity: 1 });
      await run();

      expect(await run({ dayId: DAY_IDS.d4 })).toMatchObject(refusal(429, 'routeRateLimited'));
      expect(written()).toHaveLength(1);
    });

    it('answers where there is no road, and logs an outage, storing nothing', async () => {
      const failingWith = (failure) =>
        setUp({
          answer: async () => {
            throw failure;
          },
        });
      const outage = new RoutingUnavailableError('the routing server answered 502');
      const [lost, down] = [failingWith(new NoRouteError('error 442')), failingWith(outage)];

      expect(await lost.run()).toEqual(refusal(400, 'routeNotFound'));
      expect(await down.run()).toMatchObject(refusal(503, 'routingUnavailable'));
      expect(down.warn).toHaveBeenCalledWith(outage);
      expect([...lost.written(), ...down.written()]).toEqual([]);
    });
  });

  describe('for a line of the rider', () => {
    it('stores it as it is, asking no routing server, and answers it by its day then', async () => {
      const { findRoutes, run } = setUp();

      const { status, jsonBody } = await run(LINE);

      expect(status).toBe(200);
      expect(jsonBody).toMatchObject({
        routeId: lineFingerprint(TRIP_LINE_ID),
        isLine: true,
        distanceKm: 11.1,
        points: LINE.points,
      });
      expect(await run({ dayId: LINE_DAY_ID })).toEqual({ status, jsonBody });
      expect(findRoutes).not.toHaveBeenCalled();
    });

    it('keeps the first line of an id', async () => {
      const { run, written } = setUp();
      const { jsonBody } = await run(LINE);

      expect(
        (
          await run({
            ...LINE,
            points: [
              [10, 10],
              [11, 11],
            ],
          })
        ).jsonBody,
      ).toEqual(jsonBody);
      expect(written()).toHaveLength(1);
    });

    it('answers over the rate of saving', async () => {
      const { run, written } = setUp({ saveCapacity: 1 });
      await run(LINE);

      expect(await run({ ...LINE, lineId: COPY_ID })).toMatchObject({
        headers: { 'Retry-After': '12' },
        ...refusal(429, 'collectionRateLimited'),
      });
      expect(written()).toHaveLength(1);
    });

    const pointsOf = (count) => Array.from({ length: count }, () => [50, 8]);

    it.each([
      ['5000 points', { points: pointsOf(5000), heights: [] }],
      ['heights down to -500 and up to 9000', { heights: [-500, 9000] }],
    ])('accepts %s', async (_title, change) => {
      expect((await setUp().run({ ...LINE, ...change })).status).toBe(200);
    });

    it.each([
      ['5001 points', { points: pointsOf(5001), heights: [] }],
      ['one point', { points: pointsOf(1), heights: [] }],
      [
        'a point off the globe',
        {
          points: [
            [91, 8],
            [50, 8],
          ],
        },
      ],
      [
        'a point of three numbers',
        {
          points: [
            [50, 8, 1],
            [50, 8],
          ],
        },
      ],
      ['a height for one of its points alone', { heights: [100] }],
      ['no word on heights', { heights: undefined }],
      ['a height no road has', { heights: [100, 9001] }],
      ['a depth no road has', { heights: [-501, 100] }],
      ['half a metre', { heights: [100.5, 100] }],
      ['an id that is no UUID', { lineId: 'l1' }],
      ['a day as well', { dayId: LINE_DAY_ID }],
      ['a distance of its own', { distanceKm: 5 }],
    ])('refuses %s', async (_title, change) => {
      const { run, written } = setUp();

      expect(await run({ ...LINE, ...change })).toEqual(refusal(400, 'collectionInvalid'));
      expect(written()).toEqual([]);
    });
  });

  it('refuses a body full of heights without a look at each, which would hold up the others', () => {
    const { error } = wantedRouteSchema.safeParse({ ...LINE, heights: Array(170_000).fill('x') });

    const [, issuesOfLine] = error.issues[0].errors;
    expect(issuesOfLine).toHaveLength(1);
    expect(issuesOfLine[0]).toMatchObject({ code: 'too_big', maximum: 5000 });
  });

  it.each([
    ['a day by no UUID', { dayId: 'd1' }],
    ['a day with a route of its own', { ...WISH, points: LINE.points }],
    ['nothing', {}],
    ['no JSON', undefined],
  ])('refuses %s', async (_title, body) => {
    expect(await setUp().run(body === undefined ? null : body)).toEqual(
      refusal(400, 'collectionInvalid'),
    );
  });

  it('takes nothing from the budget of the map while there is room', async () => {
    expect((await setUp({ routes: newRoutes(299), readCapacity: 0 }).run()).status).toBe(200);
  });

  it('keeps none over the limit of the lines sent at the same moment', async () => {
    const { run, stored } = setUp({ routes: newRoutes(299) });
    const lines = newRoutes(5).map((_, index) => ({
      ...LINE,
      lineId: `33333333-0000-4000-8000-00000000000${index}`,
    }));

    const answers = await Promise.all(lines.map((line) => run(line)));

    const refused = answers.filter(({ status }) => status === 409);
    expect(refused.length).toBeGreaterThanOrEqual(4);
    expect(refused[0]).toEqual(refusal(409, 'collectionRouteLimit'));
    expect(stored.all()).toHaveLength(304 - refused.length);
  });

  describe('when the rider has 300 routes', () => {
    it('refuses another one before asking the routing server', async () => {
      const { findRoutes, run, written } = setUp({ routes: newRoutes(300) });

      expect(await run()).toEqual(refusal(409, 'collectionRouteLimit'));
      expect(await run(LINE)).toEqual(refusal(409, 'collectionRouteLimit'));
      expect(findRoutes).not.toHaveBeenCalled();
      expect(written()).toEqual([]);
    });

    it('looks for old ones no more often than the rider may read the map', async () => {
      const { collections, run, written } = setUp({ routes: newRoutes(300), readCapacity: 1 });
      const queries = () => collections.calls.filter(({ operation }) => operation === 'query');
      expect(await run()).toEqual(refusal(409, 'collectionRouteLimit'));
      expect(queries()).toHaveLength(1);

      for (const body of [WISH, LINE]) {
        expect(await run(body)).toMatchObject({
          headers: { 'Retry-After': '12' },
          ...refusal(429, 'collectionRateLimited'),
        });
      }
      expect(queries()).toHaveLength(1);
      expect(written()).toEqual([]);
    });

    it('answers those there are, and one more in the place of one no longer named', async () => {
      const old = routeItem('old', { createdAt: new Date(0) });
      const { stored, run } = setUp({
        routes: [routeItem(lineFingerprint(TRIP_LINE_ID)), old, ...newRoutes(298)],
      });

      expect((await run(LINE)).status).toBe(200);
      expect((await run()).status).toBe(200);
      expect(stored.stored(old.id, 'u1')).toBeUndefined();
      expect(stored.all()).toHaveLength(300);
    });
  });

  it('keeps no route of a trip that is deleted while it is calculated', async () => {
    const { collections, stored, run } = setUp({
      answer: async (request) => {
        await collections.item(TRIP_ID, 'u1').delete();
        return oneLegPerStage(request);
      },
    });

    expect(await run()).toEqual(refusal(404, 'collectionNotFound'));
    expect(stored.all()).toEqual([]);
  });

  it.each([
    ["another rider's trip", FOREIGN_TRIP_ID],
    ['a collection, which has no days', COLLECTION_ID],
    ['a trip that is not there', COPY_ID],
  ])('answers 404 for %s', async (_title, collectionId) => {
    const { stored, findRoutes, run } = setUp();

    expect(await run(LINE, collectionId)).toEqual(refusal(404, 'collectionNotFound'));
    expect(findRoutes).not.toHaveBeenCalled();
    expect(stored.calls).toEqual([]);
  });

  it('returns 401 without a caller, and 403 to a new rider while every place is taken', async () => {
    const stranger = setUp({ authenticate: signedOut });
    const late = setUp({ users: fullHouse() });

    expect((await stranger.run()).status).toBe(401);
    expect(await late.run()).toEqual(RIDERS_FULL);
    for (const { collections, stored } of [stranger, late]) {
      expect([...collections.calls, ...stored.calls]).toEqual([]);
    }
  });

  it('authenticates once, so that one request counts as one', async () => {
    const authenticate = vi.fn(signedInAs('u1'));

    await setUp({ authenticate }).run();

    expect(authenticate).toHaveBeenCalledTimes(1);
  });
});
