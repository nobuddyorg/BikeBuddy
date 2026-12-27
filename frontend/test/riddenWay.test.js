import { describe, expect, it } from 'vitest';
import { shareNear, wayOf, wayUntil } from '../src/lib/riddenWay.js';

const DEGREE_KM = 111.195;

// North along one meridian, then another ride farther east: a degree each, with a gap that nobody rode.
const FIRST = [
  [0, 0],
  [0.5, 0],
  [1, 0],
];
const SECOND = [
  [1, 5],
  [2, 5],
];

describe('a way of one line or several', () => {
  it('knows how far it is to each point, and counts nothing between two lines', () => {
    const { lines, kms, km } = wayOf([FIRST, SECOND]);
    expect(lines).toEqual([FIRST, SECOND]);
    expect(kms.map((line) => line.map((value) => value / DEGREE_KM))).toEqual([
      [0, expect.closeTo(0.5), expect.closeTo(1)],
      [expect.closeTo(1), expect.closeTo(2)],
    ]);
    expect(km / DEGREE_KM).toBeCloseTo(2);
  });

  it('is no way at all without a line', () => {
    expect(wayOf([])).toEqual({ lines: [], kms: [], km: 0 });
  });
});

describe('what is ridden of a way', () => {
  const way = wayOf([FIRST, SECOND]);

  it('ends between two points where one is by then', () => {
    const { lines, here } = wayUntil(way, 0.125);
    expect(here).toEqual([expect.closeTo(0.25), 0]);
    expect(lines).toEqual([[[0, 0], here]]);
  });

  it('is the lines that are over and the one that is not', () => {
    const { lines, here } = wayUntil(way, 0.75);
    expect(here).toEqual([expect.closeTo(1.5), 5]);
    expect(lines).toEqual([FIRST, [[1, 5], here]]);
  });

  it('is one point at the start, and everything at the end', () => {
    expect(wayUntil(way, 0)).toEqual({
      lines: [
        [
          [0, 0],
          [0, 0],
        ],
      ],
      here: [0, 0],
    });
    expect(wayUntil(way, 1)).toEqual({ lines: [FIRST, SECOND], here: [2, 5] });
  });

  it('goes by the same kilometres where the points are those of a picture', () => {
    const drawn = {
      ...way,
      lines: [
        [
          [10, 90],
          [10, 50],
          [10, 10],
        ],
        [
          [80, 60],
          [40, 20],
        ],
      ],
    };
    expect(wayUntil(drawn, 0.75).here).toEqual([expect.closeTo(60), expect.closeTo(40)]);
  });

  it('is there at once if one never left the place', () => {
    const yard = [
      [
        [4, 4],
        [4, 4],
      ],
    ];
    expect(wayUntil(wayOf(yard), 0.5)).toEqual({ lines: yard, here: [4, 4] });
  });
});

describe('where on the way a place is', () => {
  const way = wayOf([FIRST, SECOND]);

  it('is at the point nearest to it', () => {
    expect(shareNear(way, { lat: 0.45, lon: 0.1 })).toBeCloseTo(0.25);
    expect(shareNear(way, { lat: 1.9, lon: 4.9 })).toBeCloseTo(1);
    expect(shareNear(way, { lat: -3, lon: 0 })).toBe(0);
  });

  it('measures degrees to the east as they are at that latitude', () => {
    // Two degrees east at 80 north are nearer than one to the south.
    const north = wayOf([
      [
        [79, 10],
        [80, 12],
      ],
    ]);
    expect(shareNear(north, { lat: 80, lon: 10 })).toBeCloseTo(1);
    const south = wayOf([
      [
        [0, 10],
        [1, 12],
      ],
    ]);
    expect(shareNear(south, { lat: 1, lon: 10 })).toBe(0);
  });

  it('is the start of a way without length', () => {
    expect(
      shareNear(
        wayOf([
          [
            [4, 4],
            [4, 4],
          ],
        ]),
        { lat: 4, lon: 4 },
      ),
    ).toBe(0);
  });
});
