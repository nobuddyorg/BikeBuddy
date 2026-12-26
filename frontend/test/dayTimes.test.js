import { describe, it, expect } from 'vitest';
import {
  daySchedules,
  hotelArrivals,
  stayArrival,
  stayFits,
  tripLoads,
} from '../src/lib/dayTimes.js';
import { DAY_IDS, DAY_ROUTE, STAY_IDS, TRIP_BODY } from './trips.js';

const { d1, d2, d3, d4, d5, d6 } = DAY_IDS;
const { W, C, T } = STAY_IDS;
const HOUR = 3600;

const straight = (hours) => ({
  ...DAY_ROUTE,
  distanceKm: hours * 50,
  durationSeconds: hours * HOUR,
  checkpoints: [
    { pointIndex: 0, km: 0, seconds: 0 },
    { pointIndex: 4, km: hours * 50, seconds: hours * HOUR },
  ],
});
const routesOf = (routes) =>
  new Map(Object.entries(routes).map(([dayId, route]) => [dayId, { routeId: dayId, route }]));
const withDay = (dayId, changes, trip = TRIP_BODY) => ({
  ...trip,
  days: trip.days.map((day) => (day.id === dayId ? { ...day, ...changes } : day)),
});
const withDefaults = (defaults, trip = TRIP_BODY) => ({
  ...trip,
  defaults: { ...trip.defaults, ...defaults },
});
const NO_BREAKS = withDefaults({ breakMinutes: 0 });

describe('the times of the days', () => {
  it('are known with the route, over the time at each stop', () => {
    const routes = routesOf({ [d1]: DAY_ROUTE, [d2]: undefined });
    const schedules = daySchedules(NO_BREAKS, routes);
    expect([...schedules.keys()]).toEqual([d1]);
    // 9:00, 90 minutes to the first stop, 30 minutes there, 60 minutes on.
    expect(schedules.get(d1).arrivals).toEqual([540, 630, 720]);
  });

  it('are none of a stop without a visit', () => {
    const [first] = TRIP_BODY.days;
    const trip = withDay(d1, { stops: [{ ...first.stops[0], visitMinutes: undefined }] });
    const schedules = daySchedules(
      { ...trip, defaults: NO_BREAKS.defaults },
      routesOf({ [d1]: DAY_ROUTE }),
    );
    expect(schedules.get(d1).arrivals).toEqual([540, 630, 690]);
  });

  it('follow the day where it says something itself, else the trip', () => {
    const routes = routesOf({ [d5]: straight(3) });
    expect(daySchedules(TRIP_BODY, routes).get(d5).arrivals).toEqual([540, 740]);
    const own = withDay(d5, { departMinute: 600, breakMinutes: 60 });
    expect(daySchedules(own, routes).get(d5).arrivals).toEqual([600, 840]);
  });
});

describe('the arrival at a hotel', () => {
  const arrivalsOf = (trip, routes) => hotelArrivals(trip, daySchedules(trip, routesOf(routes)));

  it('is compared with its check-in on the day it is reached', () => {
    const arrivals = arrivalsOf(NO_BREAKS, {
      [d1]: DAY_ROUTE,
      [d2]: straight(3),
      [d4]: straight(2),
    });
    expect([...arrivals]).toEqual([
      [d1, { arriveMinute: 720, fit: { kind: 'early', minutes: 180 } }],
      [d2, { arriveMinute: 720, fit: { kind: 'unknown', minutes: 0 } }],
    ]);
  });

  it('is late behind the end of the check-in', () => {
    const arrivals = arrivalsOf(NO_BREAKS, { [d1]: straight(12) });
    expect(arrivals.get(d1).fit).toEqual({ kind: 'late', minutes: 30 });
  });

  it('is unknown without a route', () => {
    expect(arrivalsOf(TRIP_BODY, {})).toEqual(new Map());
  });
});

describe('what makes a day too much', () => {
  const loadsOf = (trip, routes, utcOffsetOn = () => 120) => {
    const known = routesOf(routes);
    return tripLoads(trip, { routes: known, schedules: daySchedules(trip, known), utcOffsetOn });
  };
  const kindsOf = (loads, dayId) => loads.get(dayId).map(({ kind }) => kind);

  it('is nothing on short days, and is not known without a route', () => {
    const loads = loadsOf(TRIP_BODY, { [d1]: DAY_ROUTE, [d5]: straight(3), [d6]: undefined });
    expect([...loads]).toEqual([
      [d1, []],
      [d5, []],
    ]);
  });

  it('is a check-in that has closed, only where the hotel is reached', () => {
    const loads = loadsOf(withDefaults({ longDayHours: 24, breakMinutes: 0 }), {
      [d1]: straight(12),
      [d4]: straight(12),
    });
    expect(kindsOf(loads, d1)).toEqual(['afterCheckIn']);
    expect(kindsOf(loads, d4)).toEqual([]);
    const late = withDay(
      d4,
      {},
      {
        ...TRIP_BODY,
        stays: TRIP_BODY.stays.map((stay) => ({ ...stay, checkInUntilMinute: 1200 })),
      },
    );
    expect(kindsOf(loadsOf(late, { [d4]: straight(6) }), d4)).toEqual([]);
  });

  it('is the riding time from the hours of the trip on', () => {
    expect(kindsOf(loadsOf(NO_BREAKS, { [d5]: straight(7) }), d5)).toEqual(['long']);
    const easy = withDefaults({ breakMinutes: 0, longDayHours: 8 });
    expect(kindsOf(loadsOf(easy, { [d5]: straight(7) }), d5)).toEqual([]);
  });

  it('is much more than the middle of all days', () => {
    const loads = loadsOf(NO_BREAKS, { [d1]: straight(2), [d2]: straight(2), [d5]: straight(5) });
    expect(loads.get(d5)).toEqual([{ kind: 'uneven', seconds: 5 * HOUR, medianSeconds: 2 * HOUR }]);
  });

  it('is an arrival after sunset, by the clock of the place on that date', () => {
    const late = withDay(d5, { departMinute: 1200 }, NO_BREAKS);
    const asked = [];
    const loads = loadsOf(late, { [d5]: straight(3) }, (date) => {
      asked.push(date);
      return 120;
    });
    expect(asked).toEqual(['2027-06-07']);
    const [{ kind, minutes }] = loads.get(d5);
    expect(kind).toBe('afterSunset');
    // The sun sets at about 21:26 there.
    expect(minutes).toBeGreaterThan(85);
    expect(minutes).toBeLessThan(105);
  });

  it('has no sunset as long as the trip has no date', () => {
    const late = withDay(d5, { departMinute: 1200 }, { ...NO_BREAKS, startDate: undefined });
    const loads = loadsOf(late, { [d5]: straight(3) }, () => {
      throw new Error('there is no date to ask for');
    });
    expect(kindsOf(loads, d5)).toEqual([]);
  });
});

it('every booking is held against the nights at its hotel', () => {
  const unused = { ...TRIP_BODY.stays[0], id: 'unused' };
  expect(stayFits({ ...TRIP_BODY, stays: [...TRIP_BODY.stays, unused] })).toEqual([
    { stayId: W, dayId: d1, booking: { kind: 'fits' } },
    { stayId: C, dayId: d2, booking: { kind: 'tooFewNights', booked: 2, needed: 3 } },
    { stayId: T, dayId: d5, booking: { kind: 'notBooked' } },
    { stayId: 'unused', dayId: '', booking: { kind: 'unused' } },
  ]);
  expect(d3).not.toBe(d2);
});

describe('the arrival at one hotel with what is typed about it', () => {
  const routes = routesOf({ [d1]: straight(2), [d2]: straight(3), [d4]: straight(1) });
  const [stayW, stayC, stayT] = TRIP_BODY.stays;
  const typed = { ...stayW, checkInFromMinute: 600, checkInUntilMinute: 670 };

  it('goes by the fields, not by what is stored', () => {
    expect(stayArrival(NO_BREAKS, { stay: typed, routes })).toEqual({
      arriveMinute: 660,
      fit: { kind: 'tight', minutes: 10 },
    });
  });

  it('is on the first day there, not after a loop from it', () => {
    expect(stayArrival(NO_BREAKS, { stay: stayC, routes }).arriveMinute).toBe(720);
  });

  it('is not known without a route, or where nobody sleeps', () => {
    expect(stayArrival(TRIP_BODY, { stay: stayT, routes })).toBeUndefined();
    expect(stayArrival(TRIP_BODY, { stay: { ...stayW, id: STAY_IDS.X }, routes })).toBeUndefined();
  });
});
