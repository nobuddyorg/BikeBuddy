'use strict';

const { findReach } = require('./index');
const { createRateLimiter } = require('../lib/rateLimit');
const { createRiderSlots } = require('../lib/riderSlots');
const { NoRouteError, RoutingUnavailableError } = require('../lib/valhalla');
const { riderStores, fullHouse, RIDERS_FULL } = require('../../test/fakes/riderStores');
const { signedInAs, signedOut, fixedClock } = require('../../test/fakes/collaborators');
const { jsonRequest } = require('../../test/fakes/jsonRequest');

const HOTEL = { lat: 48.07, lon: 6.88 };
const WISH = { at: HOTEL, minutes: 54 };
const EDGE = [
  [48.3432191, 6.928],
  [48.1, 7.2],
  [48.3432191, 6.928],
];

function setUp({
  authenticate = signedInAs('u1'),
  users,
  rateLimiter = createRateLimiter({ capacity: 10, refillIntervalMs: 30_000 }),
  answer = async () => EDGE,
} = {}) {
  const findEdge = vi.fn(answer);
  const warn = vi.fn();
  const planSlots = createRiderSlots(1);
  const { collaborators } = riderStores({ users });
  const run = (body) =>
    findReach(
      jsonRequest(async () => body),
      {
        ...collaborators,
        authenticate,
        rateLimiter,
        planSlots,
        routing: { findReach: findEdge },
        now: fixedClock,
        warn,
      },
    );
  return { findEdge, warn, run };
}

const failingWith = (failure) => ({
  answer: async () => {
    throw failure;
  },
});
const INVALID = { status: 400, jsonBody: { error: 'errors.routeInvalid' } };

describe('POST /api/routes/reach', () => {
  it('answers with the edge of what can be reached, and nothing else', async () => {
    const { findEdge, run } = setUp();

    expect(await run(WISH)).toEqual({
      status: 200,
      jsonBody: {
        ring: [
          [48.34322, 6.928],
          [48.1, 7.2],
          [48.34322, 6.928],
        ],
      },
    });
    expect(findEdge.mock.calls).toEqual([[WISH]]);
  });

  it('thins a long edge to 500 places', async () => {
    const many = Array.from({ length: 900 }, (_, index) => [48 + Math.sin(index / 100), 7]);
    const { run } = setUp({ answer: async () => many });

    expect((await run(WISH)).jsonBody.ring).toHaveLength(500);
  });

  it.each([10, 120])('takes %i minutes', async (minutes) => {
    expect((await setUp().run({ ...WISH, minutes })).status).toBe(200);
  });

  it.each([
    ['no place', { minutes: 54 }],
    ['no time', { at: HOTEL }],
    ['less than ten minutes', { ...WISH, minutes: 9 }],
    ['more than two hours', { ...WISH, minutes: 121 }],
    ['parts of a minute', { ...WISH, minutes: 54.5 }],
    ['a place off the globe', { ...WISH, at: { lat: 91, lon: 0 } }],
    ['a field it does not know', { ...WISH, costing: 'pedestrian' }],
    ['the name of a place', { ...WISH, at: { ...HOTEL, name: 'Home of Ada' } }],
    ['no JSON', undefined],
  ])('returns 400 for %s, asking no routing server', async (_name, body) => {
    const { findEdge, run } = setUp();

    expect(await run(body)).toEqual(INVALID);
    expect(findEdge).not.toHaveBeenCalled();
  });

  it('returns 401 without a caller, and 403 to a new rider while every place is taken', async () => {
    const stranger = setUp({ authenticate: signedOut });
    const late = setUp({ users: fullHouse() });

    expect((await stranger.run(WISH)).status).toBe(401);
    expect(await late.run(WISH)).toEqual(RIDERS_FULL);
    expect(stranger.findEdge).not.toHaveBeenCalled();
    expect(late.findEdge).not.toHaveBeenCalled();
  });

  it('returns 429 over the rate the planner shares', async () => {
    const { findEdge, run } = setUp({
      rateLimiter: createRateLimiter({ capacity: 1, refillIntervalMs: 30_000 }),
    });
    await run(WISH);

    expect(await run(WISH)).toMatchObject({
      status: 429,
      jsonBody: { error: 'errors.routeRateLimited' },
    });
    expect(findEdge).toHaveBeenCalledTimes(1);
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
