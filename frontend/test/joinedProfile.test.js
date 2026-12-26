import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  fitsProfile,
  heightsBehind,
  heightsOfTracks,
  joinedProfile,
} from '../src/lib/joinedProfile.js';

const KM_PER_DEGREE = 111.195;
/** Straight north, a point each km. */
const track = (heights) => ({
  points: Array.from({ length: Math.max(heights.length, 3) }, (_, km) => [km / KM_PER_DEGREE, 8]),
  heights,
});
const rounded = (heights) => heights.map(([km, metres]) => [Number(km.toFixed(2)), metres]);

describe('the heights of a recording', () => {
  it('are told by how far the rider was', () => {
    expect(rounded(heightsOfTracks([track([100, 250, 180])]))).toEqual([
      [0, 100],
      [1, 250],
      [2, 180],
    ]);
  });

  it('go on from one track to the next, without the way between them', () => {
    const heights = heightsOfTracks([track([100, 250, 180]), track([]), track([300, 310, 320])]);
    expect(rounded(heights)).toEqual([
      [0, 100],
      [1, 250],
      [2, 180],
      [2, 300],
      [3, 310],
      [4, 320],
    ]);
  });

  it('are none where the recording has none', () => {
    expect(heightsOfTracks([track([])])).toEqual([]);
    expect(heightsOfTracks([])).toEqual([]);
  });

  it('are thinned to what can be drawn, but keep each summit, each valley and both ends', () => {
    const heights = Array.from({ length: 30_001 }, (_, index) => 500 + (index % 7));
    heights[0] = 503;
    heights[12_345] = 2757;
    heights[23_456] = 12;
    const kept = heightsOfTracks([track(heights)]);
    // Two of each of 150 steps, and of the last point.
    expect(kept.length).toBeGreaterThan(290);
    expect(kept.length).toBeLessThan(306);
    expect(Math.round(kept.find(([, metres]) => metres === 2757)[0])).toBe(12_345);
    expect(Math.round(kept.find(([, metres]) => metres === 12)[0])).toBe(23_456);
    expect(kept[0]).toEqual([0, 503]);
    expect(Math.round(kept.at(-1)[0])).toBe(30_000);
    expect(kept).toEqual(kept.toSorted(([one], [other]) => one - other));
  });

  it('need one point only for each step on the flat', () => {
    // 150 steps, and the last point.
    expect(heightsOfTracks([track(Array.from({ length: 30_001 }, () => 5))])).toHaveLength(151);
  });

  it('of a ride that never left its place are only where it stood', () => {
    const still = { points: [0, 1, 2].map(() => [48, 8]), heights: [100, 105, 103] };
    expect(heightsOfTracks([still])).toEqual([
      [0, 100],
      [0, 105],
      [0, 103],
    ]);
  });
});

it('stretches lie one behind the other', () => {
  expect(
    heightsBehind([
      [
        [0, 1],
        [5, 2],
      ],
      [],
      [
        [0, 3],
        [4, 4],
      ],
    ]),
  ).toEqual([
    [0, 1],
    [5, 2],
    [5, 3],
    [9, 4],
  ]);
});

describe('one profile of all parts', () => {
  const FIRST = {
    ...{ partId: 'one', colour: 'blue' },
    heights: [
      [0, 100],
      [60, 610],
      [171, 150],
    ],
  };
  const SECOND = {
    ...{ partId: 'two', colour: 'brown' },
    heights: [
      [0, 150],
      [80, 1012],
      [143, 90],
    ],
  };

  it('is empty without heights', () => {
    const nothing = { km: 0, lowest: 0, highest: 0, bands: [] };
    expect(joinedProfile([])).toEqual(nothing);
    expect(joinedProfile([{ ...FIRST, heights: [] }])).toEqual(nothing);
    expect(joinedProfile([{ ...FIRST, heights: [[0, 80]] }])).toEqual(nothing);
  });

  it('has a band for each, which begins where the one before ends', () => {
    const profile = joinedProfile([FIRST, { ...FIRST, partId: 'unknown', heights: [] }, SECOND]);
    expect(profile).toEqual({
      ...{ km: 314, lowest: 90, highest: 1012 },
      bands: [
        { ...FIRST, fromKm: 0, toKm: 171, lowest: 100, highest: 610 },
        {
          ...{ partId: 'two', colour: 'brown', fromKm: 171, toKm: 314, lowest: 90, highest: 1012 },
          heights: [
            [171, 150],
            [251, 1012],
            [314, 90],
          ],
        },
      ],
    });
  });
});

it('takes no more rides than can be told apart', () => {
  const rides = Array.from({ length: 41 }, (_, index) => String(index));
  expect(fitsProfile(rides)).toBe(false);
  expect(fitsProfile(rides.slice(1))).toBe(true);
});

it('keeps every height, side by side from start to end, whatever was ridden', () => {
  const stretch = fc
    .array(fc.tuple(fc.integer({ min: 1, max: 900 }), fc.integer({ min: -400, max: 5000 })), {
      minLength: 2,
      maxLength: 20,
    })
    .map((steps) => {
      let km = 0;
      return steps.map(([step, metres], index) => [index === 0 ? 0 : (km += step), metres]);
    });
  fc.assert(
    fc.property(fc.array(stretch, { minLength: 1, maxLength: 12 }), (rides) => {
      const { km, lowest, highest, bands } = joinedProfile(
        rides.map((heights, index) => ({ partId: String(index), colour: 'blue', heights })),
      );
      expect(km).toBe(rides.reduce((sum, heights) => sum + heights.at(-1)[0], 0));
      expect(bands.map(({ fromKm }) => fromKm)).toEqual([
        0,
        ...bands.slice(0, -1).map(({ toKm }) => toKm),
      ]);
      expect(bands.at(-1).toKm).toBe(km);
      const drawn = bands.flatMap(({ heights }) => heights.map(([, metres]) => metres));
      expect(drawn).toEqual(rides.flat().map(([, metres]) => metres));
      expect([lowest, highest]).toEqual([Math.min(...drawn), Math.max(...drawn)]);
    }),
  );
});
