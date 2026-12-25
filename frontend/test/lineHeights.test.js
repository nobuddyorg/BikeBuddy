import { describe, it, expect } from 'vitest';

import { heightsAlong } from '../src/lib/lineHeights.js';

const KM_PER_DEGREE = 111.195;
const pointsAt = (...km) => km.map((along) => [along / KM_PER_DEGREE, 8]);

describe('heightsAlong', () => {
  it('reads the profile at each point', () => {
    const profile = [
      [0, 100],
      [10, 200],
      [20, 0],
    ];
    expect(heightsAlong({ points: pointsAt(0, 5, 10, 15, 20), profile })).toEqual([
      100, 150, 200, 100, 0,
    ]);
  });

  it('stretches the line to the length of its profile', () => {
    const profile = [
      [0, 0],
      [11, 110],
      [22, 220],
    ];
    expect(heightsAlong({ points: pointsAt(0, 10, 20), profile })).toEqual([0, 110, 220]);
  });

  it('skips over a profile finer than the line, also where it stands still', () => {
    const profile = [
      [0, 0],
      [0, 5],
      [1, 10],
      [2, 20],
      [2, 30],
      [3, 40],
    ];
    expect(heightsAlong({ points: pointsAt(0, 3), profile })).toEqual([5, 40]);
    expect(heightsAlong({ points: pointsAt(0, 2.5, 3), profile })).toEqual([5, 35, 40]);
  });

  it('ends as high as its profile, also at the foot of a step', () => {
    const profile = [
      [0, 0],
      [2, 20],
      [2, 30],
    ];
    expect(heightsAlong({ points: pointsAt(0, 1, 2), profile })).toEqual([0, 10, 30]);
  });

  it('knows nothing without a profile, and copes with a line that leads nowhere', () => {
    expect(heightsAlong({ points: pointsAt(0, 5), profile: [] })).toEqual([]);
    expect(heightsAlong({ points: pointsAt(0, 5), profile: [[0, 100]] })).toEqual([]);
    const flat = [
      [0, 100],
      [0, 100],
    ];
    expect(heightsAlong({ points: pointsAt(4, 4), profile: flat })).toEqual([100, 100]);
  });
});
