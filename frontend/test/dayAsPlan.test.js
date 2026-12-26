import { describe, it, expect } from 'vitest';
import { dayAsPlan } from '../src/lib/dayAsPlan.js';
import { smallTrip } from './smallTrip.js';
import { DAY_IDS, DAY_ROUTE, TRIP_BODY } from './trips.js';

const { d1, d2, d4, d6 } = DAY_IDS;
const planOf = (dayId, { trip = TRIP_BODY, route = DAY_ROUTE } = {}) =>
  dayAsPlan(trip, { dayId, route, name: 'Over the Vosges' });
const withDay = (dayId, changes) => ({
  ...TRIP_BODY,
  days: TRIP_BODY.days.map((day) => (day.id === dayId ? { ...day, ...changes } : day)),
});

describe('a day as a plan', () => {
  it('has its two ends and its stops, with the names a plan knows', () => {
    expect(planOf(d2)).toEqual({
      name: 'Over the Vosges',
      stops: [
        { name: 'Hotel at the Gate', lat: 49.037, lon: 7.946 },
        { name: 'Château du Haut-Barr', lat: 48.7246, lon: 7.339 },
        { name: 'Mont Sainte-Odile', lat: 48.4373, lon: 7.4049 },
        { name: 'Hotel on the Canal', lat: 48.0794, lon: 7.3585 },
      ],
      motorwayKm: 0,
      curvy: false,
      roundTrip: false,
      route: {
        points: DAY_ROUTE.points,
        distanceKm: 152.4,
        durationSeconds: 9000,
        motorwayKm: 18.7,
        withinMotorwayLimit: true,
      },
    });
  });

  it('starts at the start of the trip, and leads home', () => {
    expect(planOf(d1).stops[0]).toEqual(TRIP_BODY.start);
    expect(planOf(d1).motorwayKm).toBe(20);
    expect(planOf(d6).stops.at(-1)).toEqual(TRIP_BODY.start);
  });

  it('is a round trip where it is a loop', () => {
    const { roundTrip, stops } = planOf(d4);
    expect(roundTrip).toBe(true);
    expect(stops.map(({ name }) => name)).toEqual(['Hotel on the Canal', 'Grand Ballon']);
  });

  it('starts where the rider wakes up', () => {
    const trip = smallTrip();
    const [first, , , last] = trip.days;
    const home = { ...last, lineId: undefined };
    const { stops } = planOf(last.id, { trip: { ...trip, days: [first, home] } });
    expect(stops[0]).toEqual({ name: 'Bakery', lat: 48.08, lon: 7.36 });
  });

  it('takes its own roads, any motorway on a transfer day', () => {
    const own = planOf(d2, { trip: withDay(d2, { motorwayKm: 50, curvy: true }) });
    expect(own).toMatchObject({ motorwayKm: 50, curvy: true });
    expect(planOf(d2, { trip: withDay(d2, { transfer: true }) }).motorwayKm).toBe(100);
  });

  it('says of its route whether it kept to the limit, where that is known', () => {
    const unlimited = { ...DAY_ROUTE, withinMotorwayLimit: undefined };
    expect(planOf(d2, { route: unlimited }).route.withinMotorwayLimit).toBe(true);
    const beyond = { ...DAY_ROUTE, withinMotorwayLimit: false };
    expect(planOf(d2, { route: beyond }).route.withinMotorwayLimit).toBe(false);
  });

  it('leaves out names there are none of', () => {
    const nameless = {
      ...TRIP_BODY,
      stays: TRIP_BODY.stays.map((stay) => ({ ...stay, name: '', address: '' })),
    };
    expect(planOf(d2, { trip: nameless }).stops[0]).toEqual({ lat: 49.037, lon: 7.946 });
  });
});
