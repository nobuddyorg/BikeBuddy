'use strict';

const { findAlternatives } = require('./index');
const { createRateLimiter } = require('../lib/rateLimit');
const { createRiderSlots } = require('../lib/riderSlots');
const { NoRouteError, RoutingUnavailableError } = require('../lib/valhalla');
const { riderStores, fullHouse, RIDERS_FULL } = require('../../test/fakes/riderStores');
const { signedInAs, signedOut, fixedClock } = require('../../test/fakes/collaborators');
const { jsonRequest } = require('../../test/fakes/jsonRequest');
const { stretchBetween } = require('../../test/fixtures/stretches');

const FROM = { lat: 0, lon: 0 };
const TO = { lat: 0.2, lon: 0 };
const WISH = { from: FROM, to: TO, motorways: false };
const roadOf = (seconds) => [{ stretches: [stretchBetween({ fromKm: 0, toKm: 22.04, seconds })] }];

function setUp({
  authenticate = signedInAs('u1'),
  users,
  rateLimiter = createRateLimiter({ capacity: 10, refillIntervalMs: 30_000 }),
  answer = async () => [roadOf(1500.4), roadOf(1700)],
} = {}) {
  const findRoutes = vi.fn(answer);
  const warn = vi.fn();
  const planSlots = createRiderSlots(1);
  const { collaborators } = riderStores({ users });
  const run = (body) =>
    findAlternatives(
      jsonRequest(async () => body),
      {
        ...collaborators,
        authenticate,
        rateLimiter,
        planSlots,
        routing: { findRoutes },
        now: fixedClock,
        warn,
      },
    );
  return { findRoutes, warn, run };
}

const failingWith = (failure) => ({
  answer: async () => {
    throw failure;
  },
});
const INVALID = { status: 400, jsonBody: { error: 'errors.routeInvalid' } };

describe('POST /api/routes/alternatives', () => {
  it('answers with the roads between two places, the best first, and asks once', async () => {
    const { findRoutes, run } = setUp();

    const response = await run(WISH);

    expect(response.status).toBe(200);
    const { alternatives } = response.jsonBody;
    expect(alternatives.map(({ durationSeconds }) => durationSeconds)).toEqual([1500, 1700]);
    for (const road of alternatives) {
      expect(Object.keys(road).sort()).toEqual(['distanceKm', 'durationSeconds', 'points']);
      expect(road.distanceKm).toBe(22);
      expect(road.points[0]).toEqual([0, 0]);
    }
    expect(findRoutes.mock.calls).toEqual([
      [{ stops: [FROM, TO], motorways: false, alternatives: true }],
    ]);
  });

  it('leaves out a road with a toll where the rider avoids them', async () => {
    const [leg] = roadOf(1500);
    const tollRoad = [{ stretches: leg.stretches.map((stretch) => ({ ...stretch, toll: true })) }];
    const { findRoutes, run } = setUp({ answer: async () => [tollRoad, roadOf(1700)] });

    const { jsonBody } = await run({ ...WISH, avoidTolls: true, avoidFerries: false });

    expect(jsonBody.alternatives.map(({ durationSeconds }) => durationSeconds)).toEqual([1700]);
    expect(findRoutes.mock.lastCall[0]).toMatchObject({ avoidTolls: true, avoidFerries: false });
    expect(await run({ ...WISH, avoidTolls: 'yes' })).toEqual(INVALID);
    expect(await run({ ...WISH, avoidFerries: 1 })).toEqual(INVALID);
  });

  it('asks for motorways where the rider wants them', async () => {
    const { findRoutes, run } = setUp();

    await run({ ...WISH, motorways: true });

    expect(findRoutes.mock.calls[0][0].motorways).toBe(true);
  });

  it.each([
    ['one place alone', { from: FROM, motorways: false }],
    ['no word on motorways', { from: FROM, to: TO }],
    ['a place off the globe', { ...WISH, to: { lat: 91, lon: 0 } }],
    ['a field it does not know', { ...WISH, userId: 'u2' }],
    ['the name of a place', { ...WISH, from: { ...FROM, name: 'Home of Ada' } }],
    ['no JSON', undefined],
  ])('returns 400 for %s, asking no routing server', async (_name, body) => {
    const { findRoutes, run } = setUp();

    expect(await run(body)).toEqual(INVALID);
    expect(findRoutes).not.toHaveBeenCalled();
  });

  it('returns 401 without a caller, and 403 to a new rider while every place is taken', async () => {
    const stranger = setUp({ authenticate: signedOut });
    const late = setUp({ users: fullHouse() });

    expect((await stranger.run(WISH)).status).toBe(401);
    expect(await late.run(WISH)).toEqual(RIDERS_FULL);
    expect(stranger.findRoutes).not.toHaveBeenCalled();
    expect(late.findRoutes).not.toHaveBeenCalled();
  });

  it('returns 429 over the rate the planner shares', async () => {
    const { findRoutes, run } = setUp({
      rateLimiter: createRateLimiter({ capacity: 1, refillIntervalMs: 30_000 }),
    });
    await run(WISH);

    expect(await run(WISH)).toMatchObject({
      status: 429,
      jsonBody: { error: 'errors.routeRateLimited' },
    });
    expect(findRoutes).toHaveBeenCalledTimes(1);
  });

  it('returns 429 while the rider has another request on the way', async () => {
    const { run } = setUp({ answer: () => new Promise(() => {}) });
    run(WISH);

    expect((await run(WISH)).status).toBe(429);
  });

  it('answers where there is no road, and logs an outage', async () => {
    const outage = new RoutingUnavailableError('the routing server answered 502');
    const lost = setUp(failingWith(new NoRouteError('error 442')));
    const down = setUp(failingWith(outage));

    expect(await lost.run(WISH)).toEqual({
      status: 400,
      jsonBody: { error: 'errors.routeNotFound' },
    });
    expect((await down.run(WISH)).status).toBe(503);
    expect(down.warn).toHaveBeenCalledWith(outage);
  });
});
