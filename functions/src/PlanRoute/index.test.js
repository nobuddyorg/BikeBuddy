'use strict';

const { planRide } = require('./index');
const { createRateLimiter } = require('../lib/rateLimit');
const { createRiderSlots } = require('../lib/riderSlots');
const { NoRouteError, RoutingUnavailableError } = require('../lib/valhalla');
const { riderStores, fullHouse, RIDERS_FULL } = require('../../test/fakes/riderStores');
const { signedInAs, signedOut, fixedClock } = require('../../test/fakes/collaborators');
const { jsonRequest } = require('../../test/fakes/jsonRequest');
const { stretchBetween } = require('../../test/fixtures/stretches');

const STOPS = [
  { lat: 0, lon: 0 },
  { lat: 0.2, lon: 0 },
];
const WISH = { stops: STOPS, motorwayKm: 0, curvy: false, roundTrip: false };
const QUIET_ROAD = stretchBetween({ fromKm: 0, toKm: 22, seconds: 1500 });

const roomyLimiter = () => createRateLimiter({ capacity: 10, refillIntervalMs: 30_000 });

function setUp({
  authenticate = signedInAs('u1'),
  users,
  queued,
  rateLimiter = roomyLimiter(),
  answer = async () => [[{ stretches: [QUIET_ROAD] }]],
} = {}) {
  const findRoutes = vi.fn(answer);
  const warn = vi.fn();
  const { collaborators } = riderStores({ users, queued });
  const planSlots = createRiderSlots(1);
  const run = (readBody, { as = authenticate } = {}) =>
    planRide(jsonRequest(readBody), {
      ...collaborators,
      authenticate: as,
      rateLimiter,
      planSlots,
      routing: { findRoutes },
      now: fixedClock,
      warn,
    });
  const withBody = (body) => vi.fn(async () => body);
  return { findRoutes, warn, run, withBody };
}

const failingWith = (failure) => ({
  answer: async () => {
    throw failure;
  },
});

describe('POST /api/routes/plan', () => {
  it('answers with the planned route', async () => {
    const { run, withBody } = setUp();

    const response = await run(withBody(WISH));

    expect(response.status).toBe(200);
    expect(response.jsonBody).toMatchObject({
      distanceKm: 22,
      durationSeconds: 1500,
      motorwayKm: 0,
      withinMotorwayLimit: true,
    });
    expect(response.jsonBody.points).toHaveLength(QUIET_ROAD.points.length);
  });

  it('plans the way home too when it is a round trip', async () => {
    const { findRoutes, run, withBody } = setUp();

    const response = await run(withBody({ ...WISH, roundTrip: true }));

    expect(response.jsonBody.distanceKm).toBe(44);
    expect(findRoutes.mock.calls.map(([{ stops }]) => stops)).toEqual([STOPS, STOPS.toReversed()]);
  });

  it('sends the routing server the stops and nothing that names the rider', async () => {
    const { findRoutes, run, withBody } = setUp();
    const stops = STOPS.map((stop) => ({ ...stop, name: 'Home of Ada' }));

    await run(withBody({ ...WISH, stops, curvy: true, userId: 'u1' }));

    expect(findRoutes.mock.calls).toEqual([
      [
        {
          ...{ stops: STOPS, motorways: false, alternatives: true },
          ...{ avoidTolls: false, avoidFerries: false },
        },
      ],
    ]);
  });

  it('returns 401 without reading the body or planning when the caller is not signed in', async () => {
    const { findRoutes, run, withBody } = setUp({ authenticate: signedOut });
    const readBody = withBody(WISH);

    const response = await run(readBody);

    expect(response).toEqual({ status: 401, jsonBody: { error: 'errors.unauthorized' } });
    expect(readBody).not.toHaveBeenCalled();
    expect(findRoutes).not.toHaveBeenCalled();
  });

  // The place in the sign-in screen alone would leave the outside service open to anybody.
  it('answers 403 to a new rider while every place is taken, asking nobody', async () => {
    const { findRoutes, run, withBody } = setUp({ users: fullHouse() });

    expect(await run(withBody(WISH))).toEqual(RIDERS_FULL);
    expect(findRoutes).not.toHaveBeenCalled();
  });

  it('answers 410 while the deletion of the account is queued', async () => {
    const { findRoutes, run, withBody } = setUp({
      authenticate: signedInAs('u1', { userOid: 'oid-1' }),
      queued: [{ id: 'oid-1', userId: 'u1' }],
    });

    expect((await run(withBody(WISH))).status).toBe(410);
    expect(findRoutes).not.toHaveBeenCalled();
  });

  it('returns 429 over the rate limit, before the body is read', async () => {
    const { findRoutes, run, withBody } = setUp({
      rateLimiter: createRateLimiter({ capacity: 1, refillIntervalMs: 30_000 }),
    });
    await run(withBody(WISH));
    const readBody = withBody(WISH);

    const response = await run(readBody);

    expect(response).toEqual({
      status: 429,
      headers: { 'Retry-After': '30' },
      jsonBody: { error: 'errors.routeRateLimited' },
    });
    expect(readBody).not.toHaveBeenCalled();
    expect(findRoutes).toHaveBeenCalledTimes(1);
  });

  it('counts the rate of each rider alone', async () => {
    const { run, withBody } = setUp({
      rateLimiter: createRateLimiter({ capacity: 1, refillIntervalMs: 30_000 }),
    });
    await run(withBody(WISH));

    expect((await run(withBody(WISH), { as: signedInAs('u2') })).status).toBe(200);
  });

  it.each([
    ['a single stop', { ...WISH, stops: STOPS.slice(0, 1) }],
    ['no curvy choice', { ...WISH, curvy: undefined }],
    ['no round trip choice', { ...WISH, roundTrip: undefined }],
    ['a JSON null', null],
  ])('returns 400 for %s, asking no routing server', async (_label, body) => {
    const { findRoutes, run, withBody } = setUp();

    const response = await run(withBody(body));

    expect(response).toEqual({ status: 400, jsonBody: { error: 'errors.routeInvalid' } });
    expect(findRoutes).not.toHaveBeenCalled();
  });

  it('returns 400 for a body that is not JSON', async () => {
    const { findRoutes, run } = setUp();

    const response = await run(async () => undefined);

    expect(response).toEqual({ status: 400, jsonBody: { error: 'errors.routeInvalid' } });
    expect(findRoutes).not.toHaveBeenCalled();
  });

  it('returns 400 when no road connects the stops', async () => {
    const { warn, run, withBody } = setUp(failingWith(new NoRouteError('error 442')));

    const response = await run(withBody(WISH));

    expect(response).toEqual({ status: 400, jsonBody: { error: 'errors.routeNotFound' } });
    expect(warn).not.toHaveBeenCalled();
  });

  it('returns 503 with Retry-After and logs why when the routing server is unavailable', async () => {
    const outage = new RoutingUnavailableError('the routing server answered 502');
    const { warn, run, withBody } = setUp(failingWith(outage));

    const response = await run(withBody(WISH));

    expect(response).toEqual({
      status: 503,
      headers: { 'Retry-After': '30' },
      jsonBody: { error: 'errors.routingUnavailable' },
    });
    expect(warn).toHaveBeenCalledWith(outage);
  });

  it('rethrows any other failure', async () => {
    const { run, withBody } = setUp(failingWith(new TypeError('a bug')));

    await expect(run(withBody(WISH))).rejects.toThrow('a bug');
  });

  describe('while a plan of the same rider is running', () => {
    /** Starts a plan whose routing server answers only once `finish` is called. */
    async function setUpRunningPlan(options) {
      const answered = Promise.withResolvers();
      const planner = setUp({ answer: () => answered.promise, ...options });
      const running = planner.run(planner.withBody(WISH));
      await vi.waitFor(() => expect(planner.findRoutes).toHaveBeenCalledTimes(1));
      const finish = () => {
        answered.resolve([[{ stretches: [QUIET_ROAD] }]]);
        return running;
      };
      return { ...planner, finish };
    }

    it('refuses a second one with 429, before the body is read', async () => {
      const { findRoutes, run, withBody, finish } = await setUpRunningPlan();
      const readBody = withBody(WISH);

      const response = await run(readBody);

      expect(response).toEqual({
        status: 429,
        headers: { 'Retry-After': '5' },
        jsonBody: { error: 'errors.routeRateLimited' },
      });
      expect(readBody).not.toHaveBeenCalled();
      expect(findRoutes).toHaveBeenCalledTimes(1);
      expect((await finish()).status).toBe(200);
    });

    it('takes nothing off the rate limit for the refused one', async () => {
      const { run, withBody, finish } = await setUpRunningPlan({
        rateLimiter: createRateLimiter({ capacity: 2, refillIntervalMs: 30_000 }),
      });
      await run(withBody(WISH));
      await finish();

      expect((await run(withBody(WISH))).status).toBe(200);
    });

    it('does not hold up another rider', async () => {
      const { findRoutes, run, withBody, finish } = await setUpRunningPlan();

      const other = run(withBody(WISH), { as: signedInAs('u2') });

      await vi.waitFor(() => expect(findRoutes).toHaveBeenCalledTimes(2));
      await finish();
      expect((await other).status).toBe(200);
    });
  });

  it.each([
    ['a planned route', async () => [[{ stretches: [QUIET_ROAD] }]], WISH],
    ['a refused body', async () => [], null],
    ['an outage', failingWith(new RoutingUnavailableError('down')).answer, WISH],
    ['a thrown failure', failingWith(new TypeError('a bug')).answer, WISH],
  ])('lets the rider plan again after %s', async (_label, firstAnswer, firstBody) => {
    const { findRoutes, run, withBody } = setUp({ answer: firstAnswer });
    await run(withBody(firstBody)).catch(() => {});
    findRoutes.mockResolvedValue([[{ stretches: [QUIET_ROAD] }]]);

    expect((await run(withBody(WISH))).status).toBe(200);
  });
});
