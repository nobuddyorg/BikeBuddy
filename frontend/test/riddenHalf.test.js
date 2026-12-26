import { describe, it, expect } from 'vitest';
import { riddenHalf, tripProgress } from '../src/lib/riddenHalf.js';
import { DAY_IDS, TRIP_BODY } from './trips.js';

const { d1, d2, d3 } = DAY_IDS;
const TOURS = [{ id: 'long', distance: 180.5 }, { id: 'short', distance: 50.5 }, { id: 'old' }];
const ROUTES = new Map([
  [d1, { routeId: 'r1', route: { distanceKm: 152.4 } }],
  [d2, { routeId: '' }],
]);

const riddenOf = (changes) =>
  riddenHalf({
    trip: {
      ...TRIP_BODY,
      days: TRIP_BODY.days.map((day) => ({ ...day, ...changes[day.id] })),
    },
    routes: ROUTES,
    tours: TOURS,
  });

describe('the ridden half of a trip', () => {
  it('is empty before anything is ridden', () => {
    expect(riddenOf({})).toEqual([]);
  });

  it('sums the rides of a day beside what was planned', () => {
    expect(riddenOf({ [d1]: { tourIds: ['long', 'short'] } })).toEqual([
      { dayId: d1, tourIds: ['long', 'short'], plannedKm: 152.4, riddenKm: 231 },
    ]);
  });

  it('has nothing planned where there is no route, or none yet', () => {
    expect(riddenOf({ [d2]: { tourIds: ['long'] }, [d3]: { tourIds: ['short'] } })).toEqual([
      { dayId: d2, tourIds: ['long'], plannedKm: 0, riddenKm: 180.5 },
      { dayId: d3, tourIds: ['short'], plannedKm: 0, riddenKm: 50.5 },
    ]);
  });

  it('forgets a ride that was deleted, and a day with none left', () => {
    expect(riddenOf({ [d1]: { tourIds: ['gone', 'short'] }, [d2]: { tourIds: ['gone'] } })).toEqual(
      [{ dayId: d1, tourIds: ['short'], plannedKm: 152.4, riddenKm: 50.5 }],
    );
  });

  it('counts a ride of unknown length as none', () => {
    expect(riddenOf({ [d1]: { tourIds: ['old', 'short'] } })[0].riddenKm).toBe(50.5);
  });

  it('leaves out a day that is skipped', () => {
    expect(riddenOf({ [d1]: { tourIds: ['long'], skipped: true } })).toEqual([]);
  });
});

describe('the progress of a trip', () => {
  const progressOf = (changes) =>
    tripProgress({
      trip: {
        ...TRIP_BODY,
        days: TRIP_BODY.days.map((day) => ({ ...day, ...changes[day.id] })),
      },
      tours: TOURS,
    });

  it('counts the days to ride, without the one of rest', () => {
    expect(progressOf({})).toEqual({ state: 'planned', ridden: 0, total: 5 });
    expect(progressOf({ [d3]: { tourIds: ['long'] } }).ridden).toBe(0);
  });

  it('has a day as ridden while one of its rides still exists', () => {
    const changes = { [d1]: { tourIds: ['gone', 'long'] }, [d2]: { tourIds: ['gone'] } };
    expect(progressOf(changes)).toEqual({ state: 'partly', ridden: 1, total: 5 });
  });
});
