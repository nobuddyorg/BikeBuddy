import { describe, expect, it } from 'vitest';
import { pushedTo, pushRange } from '../src/lib/nightPush.js';

// Due north, one point each 0.1 degrees; the kilometres are those of the road, not of the line.
const routeOf = ({ from, stops, legKm }) => {
  const count = stops + 1;
  return {
    distanceKm: count * legKm,
    points: Array.from({ length: count * 2 + 1 }, (_, index) => [from + index * 0.1, 8]),
    checkpoints: Array.from({ length: count + 1 }, (_, index) => ({
      pointIndex: index * 2,
      km: index * legKm,
      seconds: index * 1800,
    })),
  };
};
const beside = {
  before: routeOf({ from: 48, stops: 1, legKm: 30.4 }),
  after: routeOf({ from: 48.4, stops: 2, legKm: 20.3 }),
};

describe('pushing a night along the route', () => {
  it('goes from the last stop to the next', () => {
    expect(pushRange(beside)).toEqual({ least: 31, now: 61, most: 81 });
  });

  it('never reaches a stop that lies at a whole kilometre', () => {
    const even = {
      before: routeOf({ from: 48, stops: 1, legKm: 30 }),
      after: routeOf({ from: 48.4, stops: 0, legKm: 20 }),
    };

    expect(pushRange(even)).toEqual({ least: 31, now: 60, most: 79 });
  });

  it('finds the place on the day before and on the day after', () => {
    expect(pushedTo(beside, 45.6)).toEqual({
      place: { lat: 48.3, lon: 8 },
      beforeKm: 45.6,
      afterKm: expect.closeTo(76.1, 5),
    });
    expect(pushedTo(beside, 60.8 + 10.15)).toEqual({
      place: { lat: 48.5, lon: 8 },
      beforeKm: 70.95,
      afterKm: expect.closeTo(50.75, 5),
    });
  });

  it('stays where it is in the middle', () => {
    expect(pushedTo(beside, 60.8)).toMatchObject({ place: { lat: 48.4, lon: 8 }, beforeKm: 60.8 });
  });

  it('is at the start of the next day where the two roads do not quite meet', () => {
    const apart = { ...beside, after: routeOf({ from: 48.41, stops: 2, legKm: 20.3 }) };

    expect(pushedTo(apart, 60.8).place).toEqual({ lat: 48.41, lon: 8 });
  });

  it('names no place more precisely than a metre', () => {
    const { lat, lon } = pushedTo(beside, 40).place;

    expect([lat, lon]).toEqual([Number(lat.toFixed(5)), 8]);
    expect(lat).toBeCloseTo(48.263, 3);
  });
});
