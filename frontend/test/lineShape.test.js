import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

import { shapeIndexes } from '../src/lib/lineShape.js';

const numbersTo = (count) => Array.from({ length: count }, (_, index) => index);
/** East, a corner, then north. */
const corner = (legLength) => [
  ...numbersTo(legLength).map((step) => [48, 8 + step * 1e-4]),
  ...numbersTo(legLength).map((step) => [48 + step * 1e-4, 8 + legLength * 1e-4]),
];

/** The same with each leg bent a little, as roads are: along a straight one the search is at its slowest. */
const bentCorner = (legLength) => {
  const bend = (step) => 0.05 * Math.sin((Math.PI * step) / legLength);
  return corner(legLength).map(([lat, lon], index) =>
    index < legLength ? [lat + bend(index), lon] : [lat, lon - bend(index - legLength)],
  );
};

describe('shapeIndexes', () => {
  it('keeps every point of a line that is short enough', () => {
    expect(shapeIndexes(corner(4), 8)).toEqual(numbersTo(8));
    expect(shapeIndexes([], 8)).toEqual([]);
  });

  it('keeps both ends and the corner', () => {
    expect(shapeIndexes(corner(400), 3)).toEqual([0, 400, 799]);
    expect(shapeIndexes(corner(400), 2)).toEqual([0, 799]);
  });

  it('comes to an end with a point that is nowhere', () => {
    const nowhere = Array.from({ length: 6 }, () => [NaN, NaN]);
    expect(shapeIndexes(nowhere, 3)).toHaveLength(3);
  });

  it('finds the corner of a line too long to be looked at as a whole', () => {
    const [start, middle, end] = shapeIndexes(bentCorner(26_000), 3);
    expect([start, end]).toEqual([0, 51_999]);
    expect(Math.abs(middle - 26_000)).toBeLessThanOrEqual(1);
  });

  it('measures on the ground, where a degree of longitude is shorter than one of latitude', () => {
    const bends = [
      [60, 8],
      [60.0011, 8.02],
      [60, 8.04],
      [60.02, 8.0415],
      [60.04, 8.04],
    ];
    expect(shapeIndexes(bends, 4)).toEqual([0, 1, 2, 4]);
  });

  it('takes the first of points equally far from the line', () => {
    const plateau = [
      [0, 0],
      [1, 1],
      [1, 2],
      [0, 3],
    ];
    expect(shapeIndexes(plateau, 3)).toEqual([0, 1, 3]);
  });

  it('keeps a point only with those through which it was found', () => {
    // The spike beside the bulge is sharper, but stands out from the bulge only.
    const spike = [
      [0, 0],
      [0, 1],
      [2, 2],
      [-2, 3],
      [2, 4],
      [0, 5],
      [0, 6],
    ];
    expect(shapeIndexes(spike, 3)).toEqual([0, 2, 6]);
    expect(shapeIndexes(spike, 4)).toEqual([0, 2, 3, 6]);
  });

  it('answers as many points as wished, in order, both ends among them', () => {
    const point = fc.tuple(
      fc.double({ min: -89, max: 89, noNaN: true }),
      fc.double({ min: -180, max: 180, noNaN: true }),
    );
    fc.assert(
      fc.property(
        fc.array(point, { minLength: 2, maxLength: 60 }),
        fc.integer({ min: 2, max: 20 }),
        fc.constantFrom(1, 40),
        (points, most, times) => {
          const line = numbersTo(times).flatMap(() => points);
          const kept = shapeIndexes(line, most);
          expect(kept).toHaveLength(Math.min(most, line.length));
          expect(kept[0]).toBe(0);
          expect(kept.at(-1)).toBe(line.length - 1);
          expect(kept).toEqual([...new Set(kept)].sort((one, other) => one - other));
        },
      ),
    );
  });
});
