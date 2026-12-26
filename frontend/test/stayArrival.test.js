import { describe, expect, it } from 'vitest';
import { stayArrival } from '../src/lib/stayArrival.js';
import { DAY_IDS, STAY_IDS, TRIP_BODY } from './trips.js';

const { d1, d2, d4 } = DAY_IDS;
const [stayW, stayC, stayT] = TRIP_BODY.stays;
/** An hour for each leg. */
const routeOver = (stops) => ({
  routeId: 'r',
  route: {
    checkpoints: Array.from({ length: stops + 2 }, (_, index) => ({
      ...{ pointIndex: index, km: index * 50, seconds: index * 3600 },
    })),
  },
});
const routes = new Map([
  [d1, routeOver(1)],
  [d2, routeOver(2)],
  [d4, routeOver(1)],
]);
const withDay = (dayId, changes) => ({
  ...TRIP_BODY,
  days: TRIP_BODY.days.map((day) => (day.id === dayId ? { ...day, ...changes } : day)),
});

describe('the arrival at a hotel', () => {
  it('is after the ride, its visits and pauses, beside the check-in', () => {
    // 9:00, two hours of riding and half an hour at the stop.
    expect(stayArrival(TRIP_BODY, { stay: stayW, routes })).toEqual({
      minute: 690,
      fit: { kind: 'early', minutes: 210 },
    });
    expect(
      stayArrival(TRIP_BODY, {
        stay: { ...stayW, checkInUntilMinute: 700, checkInFromMinute: 600 },
        routes,
      }),
    ).toEqual({ minute: 690, fit: { kind: 'tight', minutes: 10 } });
  });

  it('is on the first day there, not after a loop from it', () => {
    // Three hours of riding and one pause of 20 minutes; its stops take no time.
    expect(stayArrival(TRIP_BODY, { stay: stayC, routes })).toEqual({
      minute: 740,
      fit: { kind: 'unknown', minutes: 0 },
    });
  });

  it("goes by the day's own start and pauses", () => {
    const trip = withDay(d2, { departMinute: 600, breakMinutes: 0 });

    expect(stayArrival(trip, { stay: stayC, routes }).minute).toBe(780);
  });

  it('is not known without a route, or where nobody sleeps', () => {
    expect(stayArrival(TRIP_BODY, { stay: stayT, routes })).toBeUndefined();
    expect(stayArrival(TRIP_BODY, { stay: stayW, routes: new Map([[d1, { routeId: '' }]]) })).toBe(
      undefined,
    );
    expect(stayArrival(TRIP_BODY, { stay: { ...stayW, id: STAY_IDS.X }, routes })).toBeUndefined();
  });
});
