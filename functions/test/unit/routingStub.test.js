'use strict';

// The planner, for a ride and for a day of a trip, with nothing injected but its address, against the harness's routing server over HTTP.

const { planRoute } = require('../../src/lib/planRoute');
const { planDay } = require('../../src/lib/planDay');
const { checkClosures } = require('../../src/lib/closures');
const {
  NoRouteError,
  RoutingUnavailableError,
  createValhallaClient,
} = require('../../src/lib/valhalla');
const {
  PLANNED_KM,
  PLANNABLE_STOPS,
  UNREACHABLE_STOPS,
  OUTAGE_STOPS,
  PASS_DETOUR_KM,
  OVER_THE_PASS,
  UP_THE_PASS,
  startRoutingStub,
} = require('../integration/routingStub');
const { heightAt, kmAt, stopAt } = require('../fixtures/stretches');

const WISH = { stops: PLANNABLE_STOPS, motorwayKm: 9, curvy: false, roundTrip: false };

let stub;

beforeAll(async () => {
  stub = await startRoutingStub();
});

afterAll(async () => {
  await stub.close();
});

// A client each, so no test waits for its turn behind another.
const plan = (wish) => planRoute(wish, createValhallaClient({ url: stub.url }));

describe('the local routing server', () => {
  test('answers a ride that keeps to its motorway allowance', async () => {
    const route = await plan(WISH);

    expect(route.distanceKm).toBeCloseTo(PLANNED_KM, 1);
    expect(route.motorwayKm).toBeGreaterThan(0);
    expect(route.motorwayKm).toBeLessThanOrEqual(WISH.motorwayKm);
  }, 15_000);

  test('answers a round trip that keeps to the allowance in each direction', async () => {
    const route = await plan({ ...WISH, roundTrip: true });

    expect(route.distanceKm).toBeCloseTo(2 * PLANNED_KM, 1);
    expect(route.motorwayKm).toBeGreaterThan(WISH.motorwayKm);
    expect(route.withinMotorwayLimit).toBe(true);
  }, 15_000);

  test('knows no road to one destination', async () => {
    await expect(plan({ ...WISH, stops: UNREACHABLE_STOPS })).rejects.toBeInstanceOf(NoRouteError);
  });

  test('is down for another', async () => {
    await expect(plan({ ...WISH, stops: OUTAGE_STOPS })).rejects.toBeInstanceOf(
      RoutingUnavailableError,
    );
  });

  test('answers 404 for anything it does not know', async () => {
    expect((await fetch(`${stub.url}/route`)).status).toBe(404);
    expect((await fetch(`${stub.url}/locate`, { method: 'POST' })).status).toBe(404);
  });

  test('knows a loop that only passes a place, and how far one gets', async () => {
    const client = createValhallaClient({ url: stub.url });
    const [start, destination] = PLANNABLE_STOPS;
    const passed = { ...destination, through: true };

    const loop = await plan({ ...WISH, motorwayKm: 0, stops: [start, passed, stopAt(5610)] });

    expect(loop.legs).toHaveLength(1);
    expect(await client.findReach({ at: { lat: 48, lon: 7 }, minutes: 50 })).toContainEqual([
      47.5, 6.5,
    ]);
  });

  test('refuses connections once closed', async () => {
    const other = await startRoutingStub();
    await fetch(other.url);

    await other.close();

    await expect(fetch(other.url)).rejects.toThrow('fetch failed');
  });
});

describe('a day of a trip against the local routing server', () => {
  const DAY = {
    places: [5600, 5611, 5631, 5645].map(stopAt),
    motorwayKm: 9,
    motorwayAt: 'start',
    curvy: false,
    transfer: false,
    avoid: [],
  };
  const LENGTH_KM = 45;

  function dayPlanner() {
    let requests = 0;
    const countingFetch = (...request) => {
      requests += 1;
      return fetch(...request);
    };
    const client = createValhallaClient({
      url: stub.url,
      fetchRoute: countingFetch,
      wait: async () => {},
    });
    return { plan: (wish) => planDay({ ...DAY, ...wish }, client), requests: () => requests };
  }

  test.each([
    ['at the start', { motorwayAt: 'start' }, 1, 5],
    ['at the end, over the stops between', { motorwayAt: 'end' }, 1, 5],
    ['at both ends', { motorwayAt: 'both' }, 2, 5],
    ['nowhere', { motorwayKm: 0 }, 0, 1],
  ])('with its motorway %s adds up', async (_name, wish, ends, mostRequests) => {
    const planner = dayPlanner();

    const day = await planner.plan(wish);

    expect(planner.requests()).toBeLessThanOrEqual(mostRequests);
    expect(day.withinMotorwayLimit).toBe(true);
    expect(day.motorwayKm).toBeGreaterThanOrEqual(4 * ends);
    expect(day.motorwayKm).toBeLessThanOrEqual(9 * ends);
    expect(day.hasToll).toBe(ends > 0);
    expect(day.distanceKm).toBeCloseTo(LENGTH_KM, 1);
    expect(day.checkpoints.map(({ km }) => km)).toEqual([0, 11, 31, 45]);
    const places = day.checkpoints.map(({ pointIndex }) => kmAt(day.points[pointIndex][0]));
    places.forEach((km, index) => expect(km).toBeCloseTo(kmAt(DAY.places[index].lat), 1));
    expect(day.checkpoints.at(-1).seconds).toBe(day.durationSeconds);
  });

  // The way is cut where the motorway is left, so its heights come from two answers.
  test.each(['start', 'end', 'both'])(
    'has no step in its heights where two answers are joined, at the %s',
    async (motorwayAt) => {
      const planner = dayPlanner();

      const { profile, climbMetres, highestMetres } = await planner.plan({ motorwayAt });

      expect(planner.requests()).toBeGreaterThan(1);
      expect(profile[0][0]).toBe(0);
      expect(profile.at(-1)[0]).toBe(LENGTH_KM);
      for (const [km, metres] of profile) {
        // A tenth of a kilometre, to which the kilometres are rounded, is at most 13 m of climb.
        expect(Math.abs(metres - heightAt(5600 + km))).toBeLessThan(8);
      }
      expect(highestMetres).toBe(500);
      // Four and a half hills of 400 m each.
      expect(climbMetres).toBeGreaterThan(1700);
      expect(climbMetres).toBeLessThan(1900);
    },
  );

  test('leaves the road where the rider closed it', async () => {
    const planner = dayPlanner();
    const longitudesOf = ({ points }) => new Set(points.map(([, longitude]) => longitude));

    const open = await planner.plan({ motorwayKm: 0 });
    const closed = await planner.plan({ motorwayKm: 0, avoid: [stopAt(5620)] });

    expect([...longitudesOf(open)]).toEqual([0]);
    expect([...longitudesOf(closed)]).toEqual([0, 0.01]);
  });

  test('takes the side road home from the only stop of a loop', async () => {
    const [hotel, stop] = DAY.places;

    const day = await dayPlanner().plan({ places: [hotel, stop, hotel], motorwayKm: 0 });

    const { pointIndex: turn } = day.checkpoints[1];
    const longitudes = day.points.map(([, longitude]) => longitude);
    expect(new Set(longitudes.slice(0, turn + 1))).toEqual(new Set([0]));
    expect(longitudes.slice(turn + 1, -1).every((longitude) => longitude === 0.01)).toBe(true);
    expect(day.checkpoints.map(({ km }) => km)).toEqual([0, 11, 22]);
  });
});

describe('a pass that is closed in winter against the local routing server', () => {
  const [JANUARY, JULY] = ['2027-01-15T09:00', '2027-07-15T09:00'];

  async function checked(places, departAt) {
    const client = createValhallaClient({ url: stub.url, wait: async () => {} });
    const wish = {
      ...{ places, motorwayKm: 0, motorwayAt: 'start', curvy: false, transfer: false, avoid: [] },
    };
    const { points, hasTimeRestrictions } = await planDay(wish, client);
    expect(hasTimeRestrictions).toBe(true);
    return checkClosures({ wish, points, departAt }, client);
  }

  test('has a way round it that is longer', async () => {
    const { at, ...answer } = await checked(OVER_THE_PASS, JANUARY);

    expect(answer).toEqual({ closed: true, detourKm: PASS_DETOUR_KM, detourSeconds: 0 });
    expect(kmAt(at.lat)).toBeGreaterThan(5690);
    expect(kmAt(at.lat)).toBeLessThan(5720);
  });

  test('has none to a hotel upon it', async () => {
    expect(await checked(UP_THE_PASS, JANUARY)).toEqual({
      closed: true,
      at: { lat: expect.any(Number), lon: 0 },
    });
  });

  test('is not known to be closed in summer', async () => {
    expect(await checked(OVER_THE_PASS, JULY)).toEqual({ closed: false });
    expect(await checked(UP_THE_PASS, JULY)).toEqual({ closed: false });
  });
});
