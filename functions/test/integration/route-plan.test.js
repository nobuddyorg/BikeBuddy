'use strict';

const { connectHarness } = require('./harness');
const { PLANNED_KM, PLANNABLE_STOPS, UNREACHABLE_STOPS, OUTAGE_STOPS } = require('./routingStub');

const WISH = { stops: PLANNABLE_STOPS, motorwayKm: 9, curvy: false, roundTrip: false };

let rider;

beforeAll(async () => {
  rider = (await connectHarness()).newUser();
});

afterAll(async () => {
  await rider?.api.deleteAccount();
});

const plan = (body) => rider.api.sendJson('/routes/plan', { method: 'POST', body });

describe('POST /api/routes/plan', () => {
  it('plans a ride for a signed-in rider that keeps to the motorway allowance', async () => {
    const response = await plan(WISH);

    expect(response.status).toBe(200);
    const route = await response.json();
    expect(Object.keys(route).sort()).toEqual([
      'distanceKm',
      'durationSeconds',
      'motorwayKm',
      'points',
      'withinMotorwayLimit',
    ]);
    expect(route.withinMotorwayLimit).toBe(true);
    expect(route.distanceKm).toBeCloseTo(PLANNED_KM, 1);
    expect(route.motorwayKm).toBeGreaterThan(0);
    expect(route.motorwayKm).toBeLessThanOrEqual(WISH.motorwayKm);
    const [start, destination] = PLANNABLE_STOPS;
    expect(route.points[0][0]).toBeCloseTo(start.lat, 4);
    expect(route.points.at(-1)[0]).toBeCloseTo(destination.lat, 4);
  });

  it('plans a round trip with the allowance once per direction', async () => {
    const response = await plan({ ...WISH, roundTrip: true });

    expect(response.status).toBe(200);
    const route = await response.json();
    expect(route.withinMotorwayLimit).toBe(true);
    expect(route.distanceKm).toBeCloseTo(2 * PLANNED_KM, 1);
    expect(route.motorwayKm).toBeGreaterThan(WISH.motorwayKm);
    expect(route.motorwayKm).toBeLessThanOrEqual(2 * WISH.motorwayKm);
    expect(route.points.at(-1)).toEqual(route.points[0]);
  });

  it('answers 400 for a body that is not JSON', async () => {
    const response = await rider.api.request('/routes/plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"stops": ',
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'errors.routeInvalid' });
  });

  it('answers 400 when no road connects the stops', async () => {
    const response = await plan({ ...WISH, stops: UNREACHABLE_STOPS });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'errors.routeNotFound' });
  });

  it('answers 503 with Retry-After while the routing server is down', async () => {
    const response = await plan({ ...WISH, stops: OUTAGE_STOPS });

    expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toBe('30');
    expect(await response.json()).toEqual({ error: 'errors.routingUnavailable' });
  });
});

describe('POST /api/routes/alternatives', () => {
  const [from, to] = PLANNABLE_STOPS;
  const findRoads = (body) => rider.api.sendJson('/routes/alternatives', { method: 'POST', body });

  it('answers with the best road and another one between two places', async () => {
    const response = await findRoads({ from, to, motorways: false });

    expect(response.status).toBe(200);
    const { alternatives } = await response.json();
    expect(alternatives).toHaveLength(2);
    for (const road of alternatives) {
      expect(Object.keys(road).sort()).toEqual(['distanceKm', 'durationSeconds', 'points']);
      expect(road.distanceKm).toBeCloseTo(PLANNED_KM, 1);
    }
    expect(alternatives[0].points).not.toEqual(alternatives[1].points);
  });

  it('answers 400 for a body with anything else in it', async () => {
    const response = await findRoads({ from, to, motorways: false, name: 'Home' });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'errors.routeInvalid' });
  });
});
