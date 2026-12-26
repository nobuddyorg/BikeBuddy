import { describe, it, expect } from 'vitest';
import { closureHint, closureKey, goingRound } from '../src/lib/closedRoads.js';
import { MAX_AVOIDED } from '../src/lib/tripLimits.js';
import { applied } from './trips.setup.js';
import { IDS, smallTrip } from './smallTrip.js';

const { RIDE_OUT, RIDE_HOME } = IDS;
const TODAY = '2027-05-01';
const AT = { lat: 46.5286, lon: 10.4531 };
const TIMED = { routeId: 'abc', hasTimeRestrictions: true };

const withDay = (dayId, changes, trip = smallTrip()) => ({
  ...trip,
  days: trip.days.map((day) => (day.id === dayId ? { ...day, ...changes } : day)),
});
const keyOf = ({ trip = smallTrip(), route = TIMED, dayId = RIDE_OUT, today = TODAY } = {}) =>
  closureKey({ trip, routes: new Map([[dayId, { routeId: 'abc', route }]]) }, { dayId, today });

describe('what is asked about a day', () => {
  it('hangs on its route, its date and its hour', () => {
    expect(keyOf()).toBe('abc 2027-06-04 540');
    expect(keyOf({ trip: withDay(RIDE_OUT, { departMinute: 0 }) })).toBe('abc 2027-06-04 0');
    expect(keyOf({ trip: smallTrip({ startDate: '2027-01-15' }), today: '2027-01-15' })).toBe(
      'abc 2027-01-15 540',
    );
    expect(keyOf({ dayId: RIDE_HOME })).toBe('abc 2027-06-06 540');
  });

  it('is nothing without a date, and once the day is over', () => {
    expect(keyOf({ trip: smallTrip({ startDate: undefined }) })).toBe('');
    expect(keyOf({ today: '2027-06-05' })).toBe('');
  });

  it('is nothing where the roads are always open or the route is not there', () => {
    expect(keyOf({ route: { routeId: 'abc', hasTimeRestrictions: false } })).toBe('');
    expect(keyOf({ route: { routeId: 'abc', isLine: true } })).toBe('');
    expect(
      closureKey(
        { trip: smallTrip(), routes: new Map([[RIDE_OUT, { routeId: '' }]]) },
        { dayId: RIDE_OUT, today: TODAY },
      ),
    ).toBe('');
    expect(closureKey({ trip: smallTrip(), routes: new Map() }, { dayId: '', today: TODAY })).toBe(
      '',
    );
  });
});

describe('going round a closed road', () => {
  it('avoids it beside those the day avoids already', () => {
    const day = applied(smallTrip(), goingRound(smallTrip(), { dayId: RIDE_OUT, at: AT })).days[0];

    expect(day.avoid).toEqual([{ lat: 48.5, lon: 7 }, AT]);
  });

  it('avoids it on a day that avoids none', () => {
    const trip = withDay(RIDE_HOME, { lineId: undefined });

    expect(goingRound(trip, { dayId: RIDE_HOME, at: AT }).changes).toEqual({ avoid: [AT] });
  });

  it('is refused once a day avoids as much as it can', () => {
    const avoid = Array.from({ length: MAX_AVOIDED }, (_, index) => ({ lat: 48, lon: index }));
    const trip = withDay(RIDE_OUT, { avoid });

    expect(goingRound(trip, { dayId: RIDE_OUT, at: AT })).toEqual({ refused: 'tooManyAvoided' });
  });
});

describe('what a closed road is worth a look for', () => {
  const hintOf = (closure) => closureHint(smallTrip(), { dayId: RIDE_OUT, closure });

  it('is the way round it, with its length', () => {
    expect(hintOf({ closed: true, at: AT, detourKm: 50.8, detourSeconds: 6492 })).toEqual([
      {
        kind: 'closedRoad',
        dayId: RIDE_OUT,
        values: { distanceKm: 50.8 },
        operation: goingRound(smallTrip(), { dayId: RIDE_OUT, at: AT }),
      },
    ]);
  });

  it('is the day itself where there is no way round', () => {
    expect(hintOf({ closed: true, at: AT })).toEqual([
      { kind: 'noWayRound', dayId: RIDE_OUT, dialog: 'showDay' },
    ]);
  });

  it('is nothing where none is known, checked or not', () => {
    expect(hintOf({ closed: false })).toEqual([]);
    expect(hintOf({ closed: false, unchecked: true })).toEqual([]);
  });
});
