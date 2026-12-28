import { describe, expect, it } from 'vitest';
import { planFromDay } from '../src/lib/dayPlan.js';
import { without } from '../src/lib/tripParts.js';
import { smallTrip, TRIER } from './smallTrip.js';

const ROUTE = {
  routeId: 'r',
  points: [
    [49.757, 6.641],
    [48.079, 7.358],
  ],
  distanceKm: 210,
  durationSeconds: 14_400,
  motorwayKm: 0,
  withinMotorwayLimit: true,
  hasToll: true,
  hasFerry: false,
  curviness: 3,
};
const { routeId, curviness, ...PLANNED } = ROUTE;

const [RIDE_OUT, , , RIDE_HOME] = smallTrip().days;
const planOf = (days, { dayId = days.at(-1).id, route = ROUTE } = {}) =>
  planFromDay(smallTrip({ days }), { dayId, name: 'My day', route });

describe('planFromDay', () => {
  it('has the places, the roads and the route of the day', () => {
    expect([routeId, curviness]).toEqual(['r', 3]);
    expect(planOf([RIDE_OUT])).toEqual({
      name: 'My day',
      stops: [
        { name: 'Trier', lat: 49.757, lon: 6.641 },
        { name: 'Metz', lat: 49.12, lon: 6.177 },
        { lat: 48.6, lon: 6.9 },
        { name: 'Hotel Sonne', lat: 48.079, lon: 7.358 },
      ],
      motorwayKm: 0,
      curvy: true,
      avoidTolls: false,
      avoidFerries: false,
      roundTrip: false,
      route: PLANNED,
    });
  });

  it('takes what the day sets for itself', () => {
    const plan = planOf([{ ...RIDE_OUT, motorwayKm: 35, curvy: false }]);
    expect([plan.motorwayKm, plan.curvy]).toEqual([35, false]);
    const { avoidTolls, avoidFerries } = planOf([{ ...RIDE_OUT, avoidFerries: true }]);
    expect([avoidTolls, avoidFerries]).toEqual([false, true]);
  });

  it('takes any motorway on a transfer day', () => {
    expect(planOf([{ ...RIDE_OUT, motorwayKm: 35, transfer: true }]).motorwayKm).toBe(100);
  });

  it('starts where the night before was, or where one woke up', () => {
    const ordinary = { ...RIDE_HOME };
    delete ordinary.lineId;
    expect(planOf([RIDE_OUT, ordinary]).stops).toEqual([
      { name: 'Bakery', lat: 48.08, lon: 7.36 },
      TRIER,
    ]);
    const stays = smallTrip().stays.map((stay) => without(stay, ['wakeUpAt']));
    const trip = smallTrip({ stays, days: [RIDE_OUT, ordinary] });
    const { stops } = planFromDay(trip, { dayId: ordinary.id, name: 'A', route: ROUTE });
    expect(stops[0]).toEqual({ name: 'Hotel Sonne', lat: 48.079, lon: 7.358 });
  });

  it('makes a round trip of a loop, whatever its motorway', () => {
    const loop = { ...RIDE_OUT, id: 'loop' };
    const plan = planOf([RIDE_OUT, loop, { ...loop, id: 'last' }], { dayId: 'loop' });
    expect(plan.roundTrip).toBe(true);
    expect(plan.stops.map(({ name }) => name)).toEqual(['Hotel Sonne', 'Metz', undefined]);
    expect(plan.motorwayKm).toBe(0);
  });

  it.each([
    ['lat', { lat: TRIER.lat, lon: 6 }],
    ['lon', { lat: 49, lon: TRIER.lon }],
  ])('leads elsewhere even where the %s is the same', (_, place) => {
    const end = { kind: 'place', name: 'Near', ...place };
    expect(planOf([{ ...RIDE_OUT, end }]).roundTrip).toBe(false);
  });

  it('goes without a route the API did not calculate as one of a plan', () => {
    const route = without(ROUTE, ['motorwayKm']);
    expect(planOf([RIDE_OUT], { route })).not.toHaveProperty('route');
  });

  it('follows an exact line with as many stops as a plan holds', () => {
    const points = Array.from({ length: 60 }, (_, index) => [
      48 + index * 0.01,
      7 + (index % 7) / 9,
    ]);
    const plan = planOf([{ ...RIDE_HOME }], { route: { ...ROUTE, points } });
    expect(plan.stops).toHaveLength(10);
    expect(plan.stops[0]).toEqual({ lat: 48, lon: 7 });
    expect(
      plan.stops.every(({ lat, lon }) => points.some(([y, x]) => y === lat && x === lon)),
    ).toBe(true);
    expect(plan).toMatchObject({ name: 'My day', roundTrip: false, curvy: true, motorwayKm: 0 });
    expect(plan).not.toHaveProperty('route');
  });
});
