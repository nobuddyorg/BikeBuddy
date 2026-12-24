'use strict';

// The planner with nothing injected but its address, against the harness's routing server over HTTP.

const { planRoute } = require('../../src/lib/planRoute');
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
  startRoutingStub,
} = require('../integration/routingStub');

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

  test('answers 404 for anything but POST /route', async () => {
    expect((await fetch(`${stub.url}/route`)).status).toBe(404);
    expect((await fetch(`${stub.url}/isochrone`, { method: 'POST' })).status).toBe(404);
  });

  test('refuses connections once closed', async () => {
    const other = await startRoutingStub();
    await fetch(other.url);

    await other.close();

    await expect(fetch(other.url)).rejects.toThrow('fetch failed');
  });
});
