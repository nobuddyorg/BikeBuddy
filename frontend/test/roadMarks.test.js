import { describe, expect, it } from 'vitest';
import { roadMarks } from '../src/lib/roadMarks.js';

// Along the equator; the road is a little longer than the line, twice as much in its second half.
const POINTS = [
  [0, 0],
  [0, 1],
  [0, 2],
  [0, 3],
  [0, 4],
];
const PLANNED = { points: POINTS, distanceKm: 400 };
const DAY = {
  ...PLANNED,
  distanceKm: 600,
  outline: [POINTS[0], POINTS[2], POINTS[4]],
  checkpoints: [
    { pointIndex: 0, km: 0 },
    { pointIndex: 2, km: 200 },
    { pointIndex: 4, km: 600 },
  ],
};
const rounded = ([lat, lon]) => [lat, Number(lon.toFixed(6))];
const shown = (route) =>
  roadMarks(route).map(({ kind, points, middle: { lat, lon } }) => ({
    kind,
    points: points.map(rounded),
    middle: rounded([lat, lon]),
  }));

describe('the ferries and toll roads of a route', () => {
  it('are none without any, or where it is not known where they are', () => {
    expect(roadMarks({ ...PLANNED, ferries: [], tolls: [] })).toEqual([]);
    expect(roadMarks({ hasFerry: true, hasToll: true })).toEqual([]);
  });

  it('are parts of its line, with their middle', () => {
    expect(shown({ ...PLANNED, tolls: [[50, 250]] })).toEqual([
      {
        kind: 'toll',
        points: [
          [0, 0.5],
          [0, 1],
          [0, 2],
          [0, 2.5],
        ],
        middle: [0, 1.5],
      },
    ]);
  });

  it('are where the kilometres of the day say, which its stops divide', () => {
    expect(shown({ ...DAY, ferries: [[100, 400]] })).toEqual([
      {
        kind: 'ferry',
        points: [
          [0, 1],
          [0, 2],
          [0, 3],
        ],
        middle: [0, 2.25],
      },
    ]);
  });

  it('are on the outline of a day nobody opened yet', () => {
    const [{ points }] = shown({ ...DAY, points: undefined, ferries: [[150, 450]] });

    expect(points).toEqual([
      [0, 1],
      [0, 2],
      [0, 3],
    ]);
  });

  it('begin and end between two points in whatever direction', () => {
    const north = {
      points: [
        [2, 1],
        [4, 2],
      ],
      distanceKm: 100,
    };

    expect(shown({ ...north, tolls: [[25, 75]] })).toEqual([
      {
        kind: 'toll',
        points: [
          [2.5, 1.25],
          [3.5, 1.75],
        ],
        middle: [3, 1.5],
      },
    ]);
  });

  it('can be the whole way, and end a rounding beyond it', () => {
    const [{ points }] = shown({ ...PLANNED, ferries: [[0, 400.1]] });

    expect(points).toEqual([...POINTS, POINTS[4]]);
  });

  it('are one with half a kilometre in between, and two with more', () => {
    const middles = (tolls) => shown({ ...PLANNED, tolls }).map(({ middle: [, lon] }) => lon);

    expect(
      middles([
        [0, 99.5],
        [100, 150],
        [150.5, 200],
      ]),
    ).toEqual([1]);
    expect(
      middles([
        [0, 100],
        [100.6, 200.6],
      ]),
    ).toEqual([0.5, 1.506]);
  });

  it('are the ferries first', () => {
    const both = { ...PLANNED, tolls: [[10, 20]], ferries: [[100, 200]] };

    expect(shown(both).map(({ kind }) => kind)).toEqual(['ferry', 'toll']);
  });
});
