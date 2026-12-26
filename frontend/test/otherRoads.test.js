import { describe, it, expect } from 'vitest';
import { otherRoads } from '../src/lib/otherRoads.js';

const road = (points, distanceKm = 100, durationSeconds = 6000) => ({
  points,
  distanceKm,
  durationSeconds,
});
const PRESENT = road([
  [60, 8],
  [60, 9],
  [60, 10],
]);

describe('other roads', () => {
  it('have the place that leads over them, and how much longer they are', () => {
    const north = road(
      [
        [60, 8],
        [60.2, 8.5],
        [60.3, 9],
        [60, 10],
      ],
      112,
      5400,
    );

    expect(otherRoads({ roads: [north], present: PRESENT })).toEqual([
      { ...north, via: { lat: 60.3, lon: 9 }, moreKm: 12, moreSeconds: -600 },
    ]);
  });

  it('are not the present one, also with other points or a house further', () => {
    const same = road([
      [60, 8],
      [60, 8.4],
      [60, 9.7],
      [60, 10],
    ]);
    const nearly = road([
      [60, 8],
      [60.0026, 9],
      [60, 10],
    ]);

    expect(otherRoads({ roads: [PRESENT, same, nearly], present: PRESENT })).toEqual([]);
  });

  it('begin at 300 metres', () => {
    // At the equator, where no rounding is in the way.
    const from = (lat) =>
      road([
        [lat, 8],
        [lat, 9],
      ]);
    expect(otherRoads({ roads: [from(0.3 / 111.32)], present: from(0) })).toHaveLength(1);

    const over = (lat) =>
      road([
        [60, 8],
        [lat, 9],
        [60, 10],
      ]);

    expect(otherRoads({ roads: [over(60.0028)], present: PRESENT })).toHaveLength(1);
  });

  it('may lie to the east as well', () => {
    const meridian = road([
      [60, 8],
      [61, 8],
    ]);
    const east = road([
      [60, 8],
      [60.5, 8.1],
      [61, 8],
    ]);

    expect(otherRoads({ roads: [east], present: meridian })[0].via).toEqual({
      lat: 60.5,
      lon: 8.1,
    });
  });

  it('are measured as they lie on the ground: a degree east is short in the north', () => {
    const meridian = road([
      [60, 8],
      [61, 8],
    ]);
    // 0.004 degrees are 445 m to the north, and 223 m to the east here.
    const beside = road([
      [60, 8],
      [60.5, 8.004],
      [61, 8],
    ]);

    expect(otherRoads({ roads: [beside], present: meridian })).toEqual([]);
  });

  it('take the first of two places that are as far', () => {
    const twice = road([
      [60, 8],
      [60.1, 8.5],
      [60.1, 9.5],
      [60, 10],
    ]);

    expect(otherRoads({ roads: [twice], present: PRESENT })[0].via).toEqual({
      lat: 60.1,
      lon: 8.5,
    });
  });

  it('are found with thousands of points', () => {
    const wave = (height) =>
      road(
        Array.from({ length: 2500 }, (_, index) => [
          60 + height * Math.sin((Math.PI * index) / 2499),
          8 + index / 1250,
        ]),
      );
    const [found] = otherRoads({ roads: [wave(0.3)], present: wave(0) });

    expect(found.via.lat).toBeCloseTo(60.3, 2);
  });
});
