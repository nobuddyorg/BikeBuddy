import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { discsOn } from '../src/lib/shareDiscs.js';

const at = (x, y = 0) => ({ x, y });
const line = (...parts) => ({ id: 'a', parts });
const centres = (lines, diameter = 10) =>
  discsOn({ lines, diameter }).map(({ centre: { x, y } }) => [Math.round(x), Math.round(y)]);

describe('discsOn', () => {
  it('stands in the middle of the way, not of the points', () => {
    const ride = line([at(0), at(1), at(2), at(100)]);
    const discs = discsOn({ lines: [ride], diameter: 10 });
    expect(discs).toEqual([{ line: ride, centre: { x: 50, y: 0 } }]);
  });

  it('stands there on a line that leads down as well', () => {
    expect(centres([line([at(20, 30), at(60, 90)])])).toEqual([[40, 60]]);
  });

  it('counts the way over all parts, without what lies between them', () => {
    expect(centres([line([at(0), at(10)], [at(50), at(50, 90)])])).toEqual([[50, 40]]);
    expect(centres([line([at(0), at(60)], [at(500), at(540)])])).toEqual([[50, 0]]);
  });

  it('gives way along its line to those before, first forwards a little, then back', () => {
    const same = line([at(0), at(100)]);
    expect(centres([same, same, same])).toEqual([
      [50, 0],
      [40, 0],
      [60, 0],
    ]);
    // Two that only touch are apart.
    expect(centres([same, line([at(50, 10), at(50, 10)])])).toEqual([
      [50, 0],
      [50, 10],
    ]);
  });

  it('gives way to a square, whose corners reach further than a disc', () => {
    const slope = line([at(0), at(50, 50), at(100, 100)]);
    expect(centres([slope, slope], 12)).toEqual([
      [50, 50],
      [30, 30],
    ]);
  });

  it('is on every line or on none', () => {
    const short = line([at(0), at(9)]);
    expect(centres([short, line([at(0, 100), at(9, 100)])])).toHaveLength(2);
    expect(centres([short, short])).toEqual([]);
  });

  it('leaves out a line of which nothing is left, or only a point', () => {
    const seen = line([at(0), at(100)]);
    expect(centres([line(), seen, line([]), line([at(3)])])).toEqual([[50, 0]]);
  });

  it('stands on a line that never left its place', () => {
    expect(centres([line([at(7, 3), at(7, 3)])])).toEqual([[7, 3]]);
  });

  it('never lies over another', () => {
    const point = fc.record({
      x: fc.integer({ max: 500, min: 0 }),
      y: fc.integer({ max: 500, min: 0 }),
    });
    const ride = fc.record({ parts: fc.array(fc.array(point)) });
    fc.assert(
      fc.property(fc.array(ride, { maxLength: 8 }), (lines) => {
        const places = discsOn({ lines, diameter: 40 }).map(({ centre }) => centre);
        const distances = places.flatMap((one, index) =>
          places
            .slice(index + 1)
            .map((other) => Math.max(Math.abs(one.x - other.x), Math.abs(one.y - other.y))),
        );
        expect(distances.filter((distance) => distance < 40)).toEqual([]);
      }),
    );
  });
});
