import { describe, it, expect } from 'vitest';

import { distanceKm, kilometresAlong } from '../src/lib/earthDistance.js';

const COLMAR = { lat: 48.0794, lon: 7.3585 };
const TITISEE = { lat: 47.902, lon: 8.148 };

describe('distanceKm', () => {
  it('is the distance as the crow flies, in both directions', () => {
    expect(distanceKm(COLMAR, TITISEE)).toBeCloseTo(62, 0);
    expect(distanceKm(TITISEE, COLMAR)).toBeCloseTo(distanceKm(COLMAR, TITISEE), 9);
    expect(distanceKm({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })).toBeCloseTo(111.19, 2);
    expect(distanceKm({ lat: 60, lon: 0 }, { lat: 60, lon: 1 })).toBeCloseTo(55.6, 1);
  });

  it('is zero at one place and takes the short way over the date line', () => {
    expect(distanceKm(COLMAR, COLMAR)).toBe(0);
    expect(distanceKm({ lat: 0, lon: 179.5 }, { lat: 0, lon: -179.5 })).toBeCloseTo(111.19, 2);
  });

  it('is half the way round the earth between its ends, whatever is rounded', () => {
    for (let lat = -90; lat <= 90; lat += 0.7) {
      expect(distanceKm({ lat, lon: 0 }, { lat: -lat, lon: 180 })).toBeCloseTo(6371 * Math.PI, 3);
    }
  });
});

describe('kilometresAlong', () => {
  it('counts from the first point on', () => {
    const [start, middle, end] = kilometresAlong([
      [0, 0],
      [1, 0],
      [0, 0],
    ]);
    expect(start).toBe(0);
    expect(middle).toBeCloseTo(111.19, 2);
    expect(end).toBeCloseTo(222.39, 2);
    expect(kilometresAlong([])).toEqual([]);
  });
});
