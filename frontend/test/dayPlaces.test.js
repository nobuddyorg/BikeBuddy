import { describe, it, expect } from 'vitest';
import { bestLineOf, halfwayOf, stopIndexFor, stopsAlong } from '../src/lib/dayPlaces.js';
import { countingIds } from './smallTrip.js';
import { DAY_ROUTE, STOP_IDS, TRIP_BODY } from './trips.js';

const at = (lon, lat = 48) => ({ lat, lon });

describe('the middle of a day', () => {
  const [day] = TRIP_BODY.days;

  it('is where half of the riding is done, with the stop that follows', () => {
    const { km, beforeId, lat, lon } = halfwayOf(DAY_ROUTE, day);
    // 4500 of 5400 seconds to the first stop.
    expect(km).toBeCloseTo(76.75, 2);
    expect(beforeId).toBe(STOP_IDS.a);
    expect(lat).toBeCloseTo(49.6, 1);
    expect(lon).toBeCloseTo(8.29, 1);
  });

  it('is behind the last stop where that comes earlier', () => {
    const checkpoints = [
      { pointIndex: 0, km: 0, seconds: 0 },
      { pointIndex: 2, km: 92.1, seconds: 3000 },
      { pointIndex: 4, km: 152.4, seconds: 9000 },
    ];
    expect(halfwayOf({ ...DAY_ROUTE, checkpoints }, day).beforeId).toBe('');
  });

  it('is on the way to the next stop where it falls on one', () => {
    const checkpoints = [
      { pointIndex: 0, km: 0, seconds: 0 },
      { pointIndex: 2, km: 92.1, seconds: 4500 },
      { pointIndex: 4, km: 152.4, seconds: 9000 },
    ];
    expect(halfwayOf({ ...DAY_ROUTE, checkpoints }, day)).toMatchObject({ km: 92.1, beforeId: '' });
  });

  it('is found on the outline as long as the points are missing', () => {
    const summary = { ...DAY_ROUTE, points: undefined };
    const exact = halfwayOf(DAY_ROUTE, day);
    const near = halfwayOf(summary, day);
    expect(near.km).toBe(exact.km);
    expect(Math.abs(near.lat - exact.lat)).toBeLessThan(0.1);
    expect(Math.abs(near.lon - exact.lon)).toBeLessThan(0.1);
  });
});

describe('the place of a new stop', () => {
  const way = { from: at(0), stops: [at(1), at(2)], to: at(3) };

  it('is where it is least out of the way', () => {
    expect(stopIndexFor(way, at(0.5))).toBe(0);
    expect(stopIndexFor(way, at(1.5, 48.2))).toBe(1);
    expect(stopIndexFor(way, at(2.9))).toBe(2);
  });

  it('has nothing to do with how far the places are apart', () => {
    expect(stopIndexFor({ from: at(0), stops: [at(10)], to: at(11) }, at(5))).toBe(0);
  });

  it('is behind the others of a loop that is as long either way', () => {
    expect(stopIndexFor({ from: at(0), stops: [at(1)], to: at(0) }, at(0.5, 48.5))).toBe(1);
  });

  it('is behind the last stop while the end is open, and before the first without a start', () => {
    const unknown = { unknown: true };
    expect(stopIndexFor({ from: at(0), stops: [at(1)], to: unknown }, at(2))).toBe(1);
    expect(stopIndexFor({ from: unknown, stops: [at(1)], to: at(2) }, at(0.9))).toBe(0);
    expect(stopIndexFor({ from: unknown, stops: [], to: unknown }, at(1))).toBe(0);
  });
});

it('an exact line becomes stops along it, without its ends', () => {
  const points = Array.from({ length: 30 }, (_, index) => [48 + Math.sin(index), 7 + index / 10]);
  const stops = stopsAlong(points, countingIds());
  expect(stops).toHaveLength(8);
  expect(new Set(stops.map(({ id }) => id)).size).toBe(8);
  expect(stops[0]).toMatchObject({ name: '', through: true });
  expect(points).toContainEqual([stops[0].lat, stops[0].lon]);
  expect(stops.map(({ lon }) => lon)).not.toContain(7);
  expect(stops.map(({ lon }) => lon)).not.toContain(points.at(-1)[1]);
  expect(stopsAlong(points.slice(0, 2), countingIds())).toEqual([]);
});

describe('the line of a route', () => {
  const outline = [
    [48, 7],
    [48.5, 7],
    [49, 7],
  ];
  const route = { outline, distanceKm: 120, durationSeconds: 7200 };

  it('is its outline from end to end until its points are there', () => {
    expect(bestLineOf(route)).toEqual({
      points: outline,
      checkpoints: [
        { pointIndex: 0, km: 0, seconds: 0 },
        { pointIndex: 2, km: 120, seconds: 7200 },
      ],
    });
    const opened = { ...route, points: outline, checkpoints: [] };
    expect(bestLineOf(opened)).toBe(opened);
  });
});
