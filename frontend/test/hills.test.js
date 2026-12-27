import { describe, expect, it } from 'vitest';
import { dayHills, hillsShape } from '../src/lib/hills.js';

const pointsOf = (path) =>
  path
    .slice(1, -1)
    .split('L')
    .map((point) => point.split(',').map(Number));

describe('one stretch of several', () => {
  it('fills its own box, on the scale of all', () => {
    const heights = [
      [50, 500],
      [60, 1000],
      [70, 500],
    ];

    expect(
      pointsOf(hillsShape({ heights, fromKm: 50, toKm: 70, lowest: 0, highest: 2000 })),
    ).toEqual([
      [0, 100],
      [0, 66],
      [500, 44],
      [1000, 66],
      [1000, 100],
    ]);
  });
});

describe('the heights of a day as a shape', () => {
  it('go from the lowest, which has some ground, to the highest at the top', () => {
    const profile = [
      [0, 300],
      [25, 1300],
      [100, 800],
    ];

    expect(pointsOf(dayHills({ profile, distanceKm: 100 }))).toEqual([
      [0, 100],
      [0, 88],
      [250, 0],
      [1000, 44],
      [1000, 100],
    ]);
  });

  it('are closed, so that they can be filled', () => {
    expect(
      dayHills({
        profile: [
          [0, 5],
          [3, 5],
        ],
        distanceKm: 3,
      }),
    ).toMatch(/^M0,100L.*L1000,100Z$/);
  });

  it('of a flat day look flat', () => {
    const profile = [
      [0, 100],
      [10, 200],
    ];

    const [, , [, top]] = pointsOf(dayHills({ profile, distanceKm: 10 }));

    expect(top).toBe(44);
  });

  it.each([[[]], [[[0, 300]]]])('are none where they are not known: %j', (profile) => {
    expect(dayHills({ profile, distanceKm: 10 })).toBe('');
  });
});
