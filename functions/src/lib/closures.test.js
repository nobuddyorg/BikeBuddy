'use strict';

const fc = require('fast-check');
const { checkClosures } = require('./closures');
const { NoRouteError, RoutingUnavailableError } = require('./valhalla');
const { kmAt, latitudeAt, stopAt, stretchBetween } = require('../../test/fixtures/stretches');

const PLACES = [stopAt(5000), stopAt(5100)];
const DEPART_AT = '2027-01-15T09:00';
const WISH = {
  places: PLACES,
  motorwayKm: 0,
  motorwayAt: 'start',
  curvy: false,
  transfer: false,
  avoid: [],
  avoidTolls: false,
  avoidFerries: false,
};
const lineOf = (fromKm, toKm) => stretchBetween({ fromKm, toKm }).points;
const RIDERS_ROAD = lineOf(5000, 5100);

const plain = (fromKm, toKm) => stretchBetween({ fromKm, toKm });
const timed = (fromKm, toKm) => ({ ...plain(fromKm, toKm), timeRestricted: true });
/** A road 7 km beside the other one, from and to the same places. */
const elsewhere = (stretch, km) => ({
  ...stretch,
  timeRestricted: false,
  km,
  points: [
    stretch.points[0],
    ...stretch.points.map(([latitude]) => [latitude, 0.1]),
    stretch.points.at(-1),
  ],
});
const legOf = (...stretches) => [{ stretches }];

const OVER_THE_PASS = legOf(plain(5000, 5040), timed(5040, 5060), plain(5060, 5100));
const ROUND_IT = legOf(plain(5000, 5040), elsewhere(plain(5040, 5060), 60), plain(5060, 5100));

/** The routing server: what it answers at any time, and at a time. */
function check({ always = OVER_THE_PASS, then = always, wish = {}, points = RIDERS_ROAD } = {}) {
  const findRoutes = vi.fn(async ({ departAt }) => {
    const answer = departAt ? then : always;
    if (answer instanceof Error) throw answer;
    return [answer];
  });
  const day = { wish: { ...WISH, ...wish }, points, departAt: DEPART_AT };
  return { findRoutes, answer: checkClosures(day, { findRoutes }) };
}
const OPEN = { closed: false };
const NOT_CHECKED = { closed: false, unchecked: true };

describe('checkClosures', () => {
  it('asks for the same ride twice, the second time with date and hour', async () => {
    const avoid = [stopAt(5010)];
    const { findRoutes, answer } = check({
      wish: { avoid, avoidTolls: true, curvy: true, motorwayKm: 20 },
    });
    await answer;

    const roads = { avoid, avoidTolls: true, avoidFerries: false, motorways: false };
    const ride = { stops: PLACES, ...roads, alternatives: false };
    expect(findRoutes.mock.calls).toStrictEqual([[ride], [{ ...ride, departAt: DEPART_AT }]]);
  });

  it('takes motorways on a transfer day, as its route did', async () => {
    const { findRoutes, answer } = check({ wish: { transfer: true } });
    await answer;

    expect(findRoutes.mock.calls.map(([{ motorways }]) => motorways)).toEqual([true, true]);
  });

  it('knows a road as closed where the ride leads round it then, and names a place on it', async () => {
    const { at, ...answer } = await check({ then: ROUND_IT }).answer;

    expect(answer).toEqual({ closed: true, detourKm: 40, detourSeconds: 0 });
    expect(kmAt(at.lat)).toBeCloseTo(5050, 0);
    expect(at.lon).toBe(0);
    expect(at.lat).toBe(Number(at.lat.toFixed(5)));
  });

  it('names the part that is left where only the end of a long road is closed', async () => {
    const then = legOf(
      plain(5000, 5040),
      plain(5040, 5050),
      elsewhere(plain(5050, 5060), 40),
      plain(5060, 5100),
    );
    const { at } = await check({ then }).answer;

    expect(kmAt(at.lat)).toBeCloseTo(5055, 0);
  });

  it('names the second of two roads where the first is still ridden', async () => {
    const between = [plain(5000, 5020), timed(5020, 5030), plain(5030, 5060)];
    const end = plain(5080, 5100);
    const { answer } = check({
      always: legOf(...between, timed(5060, 5080), end),
      then: legOf(...between, elsewhere(plain(5060, 5080), 50), end),
    });

    expect(kmAt((await answer).at.lat)).toBeCloseTo(5070, 0);
  });

  it('says that there is no way round where none is left', async () => {
    const { at, ...answer } = await check({ then: new NoRouteError('error 442') }).answer;

    expect(answer).toEqual({ closed: true });
    expect(kmAt(at.lat)).toBeCloseTo(5050, 0);
  });

  it('knows nothing as closed where the ride is the same then', async () => {
    expect(await check().answer).toEqual(OPEN);
  });

  it('takes a longer ride over the very same road for no closure', async () => {
    const [{ stretches }] = OVER_THE_PASS;
    const then = legOf(...stretches, elsewhere(plain(5100, 5120), 30));

    expect(await check({ then }).answer).toEqual(OPEN);
  });

  it('takes a way that is hardly longer for no closure', async () => {
    const [{ stretches }] = OVER_THE_PASS;
    const then = legOf(stretches[0], elsewhere(stretches[1], 22), stretches[2]);

    expect(await check({ then }).answer).toEqual(OPEN);
  });

  it.each([
    ['is open at any time', { always: legOf(plain(5000, 5100)) }],
    [
      'leads elsewhere than the road of the day',
      {
        points: [
          [0, 1],
          [1, 1],
        ],
      },
    ],
    // Up to exactly half of it.
    [
      'shares only its beginning',
      {
        points: [
          [latitudeAt(5000), 0],
          [latitudeAt(5049), 0],
        ],
      },
    ],
    ['shares half of such a road with the rider', { points: lineOf(5000, 5049.8) }],
  ])('compares nothing where the ride to compare with %s', async (_title, day) => {
    const { findRoutes, answer } = check(day);

    expect(await answer).toEqual(NOT_CHECKED);
    expect(findRoutes).toHaveBeenCalledTimes(1);
  });

  it('passes on that no road leads there at any time, or that the server is down', async () => {
    const lost = new NoRouteError('error 442');
    const down = new RoutingUnavailableError('502');

    await expect(check({ always: lost }).answer).rejects.toBe(lost);
    await expect(check({ then: down }).answer).rejects.toBe(down);
  });
});

it('the place to go round is always on the part that is closed', async () => {
  const closedPart = fc
    .tuple(fc.integer({ min: 5011, max: 5088 }), fc.integer({ min: 1, max: 40 }))
    .map(([fromKm, long]) => ({ fromKm, toKm: Math.min(fromKm + long, 5089) }));
  await fc.assert(
    fc.asyncProperty(closedPart, fc.integer({ min: 11, max: 90 }), async (part, longer) => {
      const { fromKm, toKm } = part;
      const always = legOf(plain(5000, 5010), timed(5010, 5090), plain(5090, 5100));
      const then = legOf(
        plain(5000, 5010),
        timed(5010, fromKm),
        elsewhere(plain(fromKm, toKm), toKm - fromKm + longer),
        timed(toKm, 5090),
        plain(5090, 5100),
      );

      const { closed, at, detourKm } = await check({ always, then }).answer;

      expect(closed).toBe(true);
      expect(detourKm).toBeCloseTo(longer, 1);
      expect(at.lat).toBeGreaterThanOrEqual(latitudeAt(fromKm) - 1e-5);
      expect(at.lat).toBeLessThanOrEqual(latitudeAt(toKm) + 1e-5);
    }),
    // Each compares two whole rides, twice.
    { numRuns: 60 },
  );
});
