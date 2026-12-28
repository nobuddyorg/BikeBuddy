'use strict';

const { NoRouteError, RoutingUnavailableError, createValhallaClient } = require('./valhalla');
const { valhallaLeg } = require('../../test/fixtures/valhallaAnswers');
const REACH = require('../../test/fixtures/services/valhalla-reach.json');

const URL_OF_SERVER = 'http://127.0.0.1:8002';
const T0 = Date.parse('2026-09-26T10:00:00Z');
const FRANKFURT = { lat: 50.11, lon: 8.68 };
const FELDBERG = { lat: 50.23, lon: 8.45 };
const RHINE = { lat: 49.99, lon: 7.9 };
const REQUEST = { stops: [FRANKFURT, FELDBERG], motorways: true, alternatives: false };

const ONTO_THE_MOTORWAY = {
  points: [
    [50.11, 8.68],
    [50.12, 8.67],
  ],
  length: 1.3,
  time: 120,
};
const MOTORWAY = {
  points: [
    [50.12, 8.67],
    [50.15, 8.6],
    [50.2, 8.55],
  ],
  length: 12.5,
  time: 400,
  highway: true,
};
const ARRIVAL = { points: [[50.2, 8.55]], length: 0, time: 0 };
const PLAIN = { motorway: false, toll: false, ferry: false, timeRestricted: false, heights: [] };
const TRIP = { legs: [valhallaLeg([ONTO_THE_MOTORWAY, MOTORWAY, ARRIVAL])] };

const answering =
  (body, { status = 200 } = {}) =>
  async () =>
    new Response(JSON.stringify(body), { status });

/** A clock that stands still but for `advance`; waits are recorded and over at once. */
function stoppedClock() {
  let time = T0;
  const waits = [];
  return {
    waits,
    advance: (milliseconds) => (time += milliseconds),
    now: () => time,
    wait: async (milliseconds) => {
      waits.push(milliseconds);
    },
  };
}

function setUp({ respond = answering({ trip: TRIP }), clientId } = {}) {
  const fetchRoute = vi.fn(respond);
  const clock = stoppedClock();
  const { now, wait } = clock;
  const client = createValhallaClient({ url: URL_OF_SERVER, clientId, fetchRoute, now, wait });
  const sent = () => {
    const [url, init] = fetchRoute.mock.lastCall;
    return { url, ...init, body: JSON.parse(init.body) };
  };
  return { ...client, fetchRoute, clock, sent };
}

describe('the request to Valhalla', () => {
  it('posts the stops as JSON to /route, preferring motorways', async () => {
    const { findRoutes, sent } = setUp();

    await findRoutes(REQUEST);

    expect(sent()).toMatchObject({
      url: 'http://127.0.0.1:8002/route',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    expect(sent().body).toStrictEqual({
      locations: [FRANKFURT, FELDBERG],
      costing: 'motorcycle',
      costing_options: { motorcycle: { use_highways: 1 } },
      directions_type: 'maneuvers',
    });
  });

  it('follows no redirect, which would send the stops to another host', async () => {
    const { findRoutes, sent } = setUp();

    await findRoutes(REQUEST);

    expect(sent().redirect).toBe('error');
  });

  it('avoids motorways when told to', async () => {
    const { findRoutes, sent } = setUp();

    await findRoutes({ ...REQUEST, motorways: false });

    expect(sent().body.costing_options).toEqual({ motorcycle: { use_highways: 0 } });
  });

  it('avoids tolls and ferries where the rider does, and else says nothing of them', async () => {
    const { findRoutes, sent } = setUp();
    const costingFor = async (avoided) => {
      await findRoutes({ ...REQUEST, ...avoided });
      return sent().body.costing_options.motorcycle;
    };

    expect(await costingFor({ avoidTolls: true })).toEqual({ use_highways: 1, use_tolls: 0 });
    expect(await costingFor({ avoidFerries: true })).toEqual({ use_highways: 1, use_ferry: 0 });
    expect(await costingFor({ avoidTolls: false, avoidFerries: false })).toEqual({
      use_highways: 1,
    });
  });

  it.each([0, 135])('sends a heading of %i degrees with its tolerance', async (heading) => {
    const { findRoutes, sent } = setUp();

    await findRoutes({ ...REQUEST, stops: [{ ...FRANKFURT, heading }, FELDBERG] });

    expect(sent().body.locations).toStrictEqual([
      { ...FRANKFURT, heading, heading_tolerance: 45 },
      FELDBERG,
    ]);
  });

  it('asks for alternatives between two stops, the only case Valhalla has them for', async () => {
    const { findRoutes, sent } = setUp();

    await findRoutes({ ...REQUEST, alternatives: true });
    expect(sent().body.alternates).toBe(2);

    await findRoutes({ ...REQUEST, alternatives: true, stops: [FRANKFURT, FELDBERG, RHINE] });
    expect(sent().body).not.toHaveProperty('alternates');
  });

  it('leaves out what the rider avoids, and asks for heights every 100 m when told to', async () => {
    const { findRoutes, sent } = setUp();

    await findRoutes({ ...REQUEST, avoid: [RHINE], heights: true });
    expect(sent().body).toMatchObject({ exclude_locations: [RHINE], elevation_interval: 100 });

    await findRoutes({ ...REQUEST, avoid: [], heights: false });
    expect(sent().body).not.toHaveProperty('exclude_locations');
    expect(sent().body).not.toHaveProperty('elevation_interval');
  });

  it('says when the ride starts, by the clock there, only where a time is given', async () => {
    const { findRoutes, sent } = setUp();

    await findRoutes({ ...REQUEST, departAt: '2027-01-15T09:05' });

    expect(sent().body.date_time).toEqual({ type: 1, value: '2027-01-15T09:05' });
  });

  it('names the app in X-Client-Id and User-Agent only when one is configured', async () => {
    const named = setUp({ clientId: 'bikebuddy' });
    const unnamed = setUp({ clientId: '' });

    await named.findRoutes(REQUEST);
    await unnamed.findRoutes(REQUEST);

    expect(named.sent().headers).toMatchObject({
      'X-Client-Id': 'bikebuddy',
      'User-Agent': 'bikebuddy',
    });
    expect(unnamed.sent().headers).toStrictEqual({ 'Content-Type': 'application/json' });
  });
});

describe('a place that is only passed', () => {
  it('is no stop, and any road within 200 m of it will do', async () => {
    const { findRoutes, sent } = setUp();

    await findRoutes({ ...REQUEST, stops: [FRANKFURT, { ...FELDBERG, through: true }, FRANKFURT] });

    expect(sent().body.locations).toStrictEqual([
      FRANKFURT,
      { ...FELDBERG, type: 'through', radius: 200 },
      FRANKFURT,
    ]);
  });
});

describe('how far one gets', () => {
  const WISH = { at: { lat: 48.0712, lon: 6.8794 }, minutes: 54 };
  const area = (...rings) => ({ type: 'Polygon', coordinates: rings });
  const reach = (geometry) => answering({ features: [{ geometry }] });
  const SMALL = [
    [6, 48],
    [6.1, 48],
    [6, 48],
  ];
  const LARGE = [...SMALL.slice(0, 2), [6.1, 48.1], [6, 48]];

  it('is asked without motorways and tracks, from about there', async () => {
    const { findReach, sent } = setUp({ respond: answering(REACH), clientId: 'bikebuddy.example' });

    await findReach(WISH);

    const { url, headers, redirect, body } = sent();
    expect([url, redirect]).toEqual([`${URL_OF_SERVER}/isochrone`, 'error']);
    expect(headers).toMatchObject({ 'User-Agent': 'bikebuddy.example' });
    expect(body).toStrictEqual({
      locations: [{ lat: 48.07, lon: 6.88 }],
      costing: 'motorcycle',
      costing_options: { motorcycle: { use_highways: 0, use_trails: 0 } },
      contours: [{ time: 54 }],
      polygons: true,
      denoise: 1,
      generalize: 500,
    });
  });

  it('is the edge of the area, latitude first', async () => {
    const edge = await setUp({ respond: answering(REACH) }).findReach(WISH);

    expect(edge.slice(0, 2)).toEqual([
      [48.343219, 6.928],
      [48.325542, 6.912],
    ]);
    expect(edge).toHaveLength(REACH.features[0].geometry.coordinates[0].length);
  });

  it.each([
    ['holes', area(LARGE, SMALL)],
    ['islands', { type: 'MultiPolygon', coordinates: [[SMALL], [LARGE], [SMALL]] }],
  ])('leaves out %s', async (_title, geometry) => {
    expect(await setUp({ respond: reach(geometry) }).findReach(WISH)).toHaveLength(4);
  });

  it.each([
    ['no area', answering({ features: [] })],
    ['a line', reach({ type: 'LineString', coordinates: SMALL })],
    ['an area without an edge', reach(area())],
    ['islands without one', reach({ type: 'MultiPolygon', coordinates: [] })],
    ['an island without an edge', reach({ type: 'MultiPolygon', coordinates: [[]] })],
    ['a place off the globe', reach(area([[6, 91]]))],
    ['a place beyond the date line', reach(area([[-181, 48]]))],
  ])('is not known from %s', async (_title, respond) => {
    await expect(setUp({ respond }).findReach(WISH)).rejects.toThrow(
      new RoutingUnavailableError('the routing server gave no area'),
    );
  });

  it('is not read from an answer of more than 200 KB', async () => {
    const respond = answering({ ...REACH, filler: 'x'.repeat(200_000) });

    await expect(setUp({ respond }).findReach(WISH)).rejects.toThrow(RoutingUnavailableError);
  });

  it('is nowhere where no road is', async () => {
    const respond = answering({ error_code: 171, error: 'No suitable edges' }, { status: 400 });

    await expect(setUp({ respond }).findReach(WISH)).rejects.toThrow(NoRouteError);
  });

  it('waits its turn behind the routes', async () => {
    const { findRoutes, findReach, clock, fetchRoute } = setUp();
    fetchRoute
      .mockImplementationOnce(answering({ trip: TRIP }))
      .mockImplementationOnce(answering(REACH));

    await findRoutes(REQUEST);
    await findReach(WISH);

    expect(clock.waits.at(-1)).toBe(1000);
  });
});

describe('the answer from Valhalla', () => {
  it('is one route of legs, each maneuver with its own part of the line', async () => {
    const { findRoutes } = setUp();

    expect(await findRoutes(REQUEST)).toStrictEqual([
      [
        {
          stretches: [
            { ...PLAIN, km: 1.3, seconds: 120, points: ONTO_THE_MOTORWAY.points },
            { ...PLAIN, motorway: true, km: 12.5, seconds: 400, points: MOTORWAY.points },
            { ...PLAIN, km: 0, seconds: 0, points: ARRIVAL.points },
          ],
        },
      ],
    ]);
  });

  const answerOf = async (leg) => {
    const { findRoutes } = setUp({ respond: answering({ trip: { legs: [leg] } }) });
    const [[{ stretches }]] = await findRoutes(REQUEST);
    return stretches;
  };

  it.each([
    ['toll', 'toll'],
    ['ferry', 'ferry'],
    ['has_time_restrictions', 'timeRestricted'],
  ])('knows the maneuvers with %s', async (flag, fact) => {
    const stretches = await answerOf(
      valhallaLeg([ONTO_THE_MOTORWAY, { ...MOTORWAY, [flag]: true }, ARRIVAL]),
    );

    expect(stretches.map((stretch) => stretch[fact])).toEqual([false, true, false]);
  });

  // 1.35 km: a height every 100 m from 0 to 1.3 km, and the last one at the end.
  const SHORT_LEG = valhallaLeg([
    { ...ONTO_THE_MOTORWAY, length: 0.1 },
    { ...MOTORWAY, length: 1.25 },
    ARRIVAL,
  ]);
  const ELEVATIONS = Array.from({ length: 15 }, (_, index) => 100 + index);

  it('gives each height once, to the maneuver it lies on, counted from its start', async () => {
    const [street, motorway, arrival] = await answerOf({ ...SHORT_LEG, elevation: ELEVATIONS });

    expect(street.heights).toEqual([
      { km: 0, elevation: 100 },
      { km: 0.1, elevation: 101 },
    ]);
    expect(motorway.heights).toHaveLength(13);
    expect(motorway.heights[0].km).toBeCloseTo(0.1, 6);
    expect(motorway.heights[0].elevation).toBe(102);
    expect(motorway.heights.at(-1).km).toBeCloseTo(1.25, 6);
    expect(motorway.heights.at(-1).elevation).toBe(114);
    expect(arrival.heights).toEqual([]);
  });

  it('leaves out heights the server does not know or no road has', async () => {
    const elevation = [-500, -499, 9000, 32768];

    const [street, motorway] = await answerOf({ ...SHORT_LEG, elevation });

    expect(street.heights).toEqual([{ km: 0.1, elevation: -499 }]);
    expect(motorway.heights.map((height) => height.elevation)).toEqual([9000]);
  });

  it('lists the alternatives after the best route', async () => {
    const detour = { legs: [valhallaLeg([{ ...ONTO_THE_MOTORWAY, length: 9 }])] };
    const { findRoutes } = setUp({
      respond: answering({ trip: TRIP, alternates: [{ trip: detour }] }),
    });

    const routes = await findRoutes(REQUEST);

    expect(routes.map(([leg]) => leg.stretches[0].km)).toEqual([1.3, 9]);
  });

  it.each([
    [154, 'the ride is too long'],
    [170, 'the stops lie in unconnected regions'],
    [171, 'a stop has no road nearby'],
    [442, 'no road connects them'],
  ])('is a NoRouteError for error %i: %s', async (code) => {
    const { findRoutes } = setUp({ respond: answering({ error_code: code }, { status: 400 }) });

    const failure = await findRoutes(REQUEST).catch((error) => error);

    expect(failure).toBeInstanceOf(NoRouteError);
    expect(failure.message).toBe(`the routing server answered 400, error ${code}`);
  });

  it.each([
    [400, 106],
    [429, 443],
    [500, 199],
    [503, undefined],
  ])('is a RoutingUnavailableError for any other %i, error %s', async (status, code) => {
    const { findRoutes } = setUp({ respond: answering({ error_code: code }, { status }) });

    const failure = await findRoutes(REQUEST).catch((error) => error);

    expect(failure).toBeInstanceOf(RoutingUnavailableError);
    expect(failure.message).toBe(`the routing server answered ${status}, error ${code}`);
  });

  it('is a RoutingUnavailableError for a refusal that says nothing', async () => {
    const { findRoutes } = setUp({ respond: answering(null, { status: 500 }) });

    await expect(findRoutes(REQUEST)).rejects.toThrow(RoutingUnavailableError);
  });

  it.each([200, 400, 502])('is a RoutingUnavailableError for a %i with HTML', async (status) => {
    const { findRoutes } = setUp({
      respond: async () => new Response('<html>Bad gateway</html>', { status }),
    });

    const failure = await findRoutes(REQUEST).catch((error) => error);

    expect(failure).toBeInstanceOf(RoutingUnavailableError);
    expect(failure.message).toBe('the routing server did not answer');
    expect(failure.cause).toBeInstanceOf(SyntaxError);
  });

  it('is a RoutingUnavailableError when nothing listens there', async () => {
    const refused = new TypeError('fetch failed');
    const { findRoutes } = setUp({ respond: () => Promise.reject(refused) });

    const failure = await findRoutes(REQUEST).catch((error) => error);

    expect(failure).toBeInstanceOf(RoutingUnavailableError);
    expect(failure.cause).toBe(refused);
  });

  it('is a RoutingUnavailableError when it takes longer than ten seconds', async () => {
    const deadline = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal);
    try {
      const { findRoutes } = setUp({
        respond: (_url, { signal }) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(signal.reason));
            deadline.abort(new DOMException('timed out', 'TimeoutError'));
          }),
      });

      const failure = await findRoutes(REQUEST).catch((error) => error);

      expect(timeout).toHaveBeenCalledWith(10_000);
      expect(failure).toBeInstanceOf(RoutingUnavailableError);
      expect(failure.cause.name).toBe('TimeoutError');
    } finally {
      timeout.mockRestore();
    }
  });
});

describe('the pace of requests', () => {
  const requestsAtOnce = ({ findRoutes }, count) =>
    Promise.allSettled(Array.from({ length: count }, () => findRoutes(REQUEST)));

  it('starts the first at once and each further one a second later', async () => {
    const client = setUp();

    await requestsAtOnce(client, 3);

    expect(client.clock.waits).toEqual([1000, 2000]);
    expect(client.fetchRoute).toHaveBeenCalledTimes(3);
  });

  it('waits only for what is left of the second', async () => {
    const { findRoutes, clock } = setUp();

    await findRoutes(REQUEST);
    clock.advance(400);
    await findRoutes(REQUEST);
    clock.advance(1600);
    await findRoutes(REQUEST);

    expect(clock.waits).toEqual([600]);
  });

  it('sends nothing before its wait is over', async () => {
    const waits = [];
    const fetchRoute = vi.fn(answering({ trip: TRIP }));
    const { findRoutes } = createValhallaClient({
      url: URL_OF_SERVER,
      fetchRoute,
      now: () => T0,
      wait: () => new Promise((resolve) => waits.push(resolve)),
    });
    await findRoutes(REQUEST);

    const second = findRoutes(REQUEST);
    await vi.waitFor(() => expect(waits).toHaveLength(1));
    expect(fetchRoute).toHaveBeenCalledTimes(1);

    waits[0]();
    await second;
    expect(fetchRoute).toHaveBeenCalledTimes(2);
  });

  it('refuses a request that would wait over ten seconds, without sending it', async () => {
    const client = setUp();

    const outcomes = await requestsAtOnce(client, 12);

    expect(outcomes.slice(0, 11).every(({ status }) => status === 'fulfilled')).toBe(true);
    expect(client.clock.waits.at(-1)).toBe(10_000);
    expect(outcomes[11].reason).toBeInstanceOf(RoutingUnavailableError);
    expect(outcomes[11].reason.message).toBe('too many requests are waiting');
    expect(client.fetchRoute).toHaveBeenCalledTimes(11);
  });

  it('gives a refused request no place in the queue', async () => {
    const client = setUp();
    await requestsAtOnce(client, 14);

    client.clock.advance(1000);
    await client.findRoutes(REQUEST);

    expect(client.clock.waits.at(-1)).toBe(10_000);
    expect(client.fetchRoute).toHaveBeenCalledTimes(12);
  });
});
