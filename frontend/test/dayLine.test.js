import { describe, it, expect } from 'vitest';
import { legOf, lineOfRoute, placeOnLine, straightLine } from '../src/lib/dayLine.js';

// Two legs along the equator, where a degree is 111.2 km; the road is a little longer.
const POINTS = [
  [0, 0],
  [0, 1],
  [0, 2],
  [0, 4],
];
const CHECKPOINTS = [
  { pointIndex: 0, km: 0, seconds: 0 },
  { pointIndex: 2, km: 300, seconds: 9000 },
  { pointIndex: 3, km: 500, seconds: 12_000 },
];
const ROUTE = {
  points: POINTS,
  outline: [POINTS[0], POINTS[3]],
  checkpoints: CHECKPOINTS,
  distanceKm: 500,
};

describe('the line of a day', () => {
  it('has the points of its route, and the kilometres of its stops', () => {
    expect(lineOfRoute(ROUTE)).toEqual({
      points: POINTS,
      marks: [
        { index: 0, km: 0 },
        { index: 2, km: 300 },
        { index: 3, km: 500 },
      ],
      stopKms: [300],
    });
  });

  it('is the outline until the day was opened', () => {
    expect(lineOfRoute({ ...ROUTE, points: undefined })).toEqual({
      points: ROUTE.outline,
      marks: [
        { index: 0, km: 0 },
        { index: 1, km: 500 },
      ],
      stopKms: [300],
    });
  });

  it('is straight without a route', () => {
    const places = [
      { lat: 0, lon: 0 },
      { lat: 0, lon: 1 },
      { lat: 0, lon: 3 },
    ];
    const { points, marks, stopKms } = straightLine(places);

    expect(points).toEqual([
      [0, 0],
      [0, 1],
      [0, 3],
    ]);
    expect(marks.map(({ index }) => index)).toEqual([0, 1, 2]);
    expect(marks.map(({ km }) => Math.round(km))).toEqual([0, 111, 334]);
    expect(stopKms.map(Math.round)).toEqual([111]);
  });
});

describe('the place that a tap means', () => {
  const placeAt = (lat, lon, route = ROUTE) => placeOnLine(lineOfRoute(route), { lat, lon });

  it('is on the line, with its kilometre on the road and the stops before it', () => {
    const place = placeAt(0.1, 1.5);

    expect(place.lat).toBeCloseTo(0, 9);
    expect(place.lon).toBeCloseTo(1.5, 9);
    expect(place.km).toBeCloseTo(225, 6);
    expect(place.leg).toBe(0);
  });

  it('is behind a stop from where that is', () => {
    expect(placeAt(0, 1.99).leg).toBe(0);
    expect(placeAt(0, 2)).toMatchObject({ km: 300, leg: 1 });
    const behind = placeAt(-0.1, 3);
    expect(behind.km).toBeCloseTo(400, 6);
    expect(behind.leg).toBe(1);
  });

  it('is an end for a tap beyond it', () => {
    expect(placeAt(0, -1)).toMatchObject({ lat: 0, lon: 0, km: 0, leg: 0 });
    expect(placeAt(0, 5)).toMatchObject({ lat: 0, lon: 4, km: 500, leg: 1 });
  });

  it('is found on the outline as well', () => {
    const { km, leg } = placeAt(0, 3, { ...ROUTE, points: undefined });

    expect(km).toBeCloseTo(375, 6);
    expect(leg).toBe(1);
  });

  it('is on the first of two lines that are as near', () => {
    const outAndBack = straightLine([
      { lat: 0, lon: 0 },
      { lat: 0, lon: 2 },
      { lat: 0, lon: 0 },
    ]);

    expect(placeOnLine(outAndBack, { lat: 0, lon: 1 }).leg).toBe(0);
  });

  it('is nearest as the map shows it, where a degree of longitude is short', () => {
    // From 60/0 up to 61/0, then on to 61/4: at this latitude 1.2 degrees east are 0.6 north.
    const corner = straightLine([
      { lat: 60, lon: 0 },
      { lat: 61, lon: 0 },
      { lat: 61, lon: 4 },
    ]);
    const place = placeOnLine(corner, { lat: 60.2, lon: 1.2 });

    expect(place.leg).toBe(0);
    expect(place.lon).toBe(0);
    expect(place.lat).toBeCloseTo(60.2, 9);
  });

  it('is the start where a day does not go anywhere', () => {
    const still = straightLine([
      { lat: 47, lon: 8 },
      { lat: 47, lon: 8 },
    ]);

    expect(placeOnLine(still, { lat: 47.1, lon: 8 })).toEqual({ lat: 47, lon: 8, km: 0, leg: 0 });
  });
});

describe('a leg', () => {
  it('has its part of the road', () => {
    expect(legOf(ROUTE, 0)).toEqual({
      points: POINTS.slice(0, 3),
      distanceKm: 300,
      durationSeconds: 9000,
    });
    expect(legOf(ROUTE, 1)).toEqual({
      points: POINTS.slice(2),
      distanceKm: 200,
      durationSeconds: 3000,
    });
  });
});
