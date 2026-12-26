import { describe, it, expect } from 'vitest';
import { insertionIndex, shareAlongSegment } from '../src/lib/routeSection.js';

// East, then south: a corner at 100/0.
const LINE = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
];
const START = { x: 0, y: 0 };
const CORNER = { x: 102, y: -3 };
const END = { x: 100, y: 100 };

const indexAt = (x, y, { line = LINE, stops = [START, CORNER, END] } = {}) =>
  insertionIndex({ line, stops, tap: { x, y }, tolerancePx: 10 });

describe('insertionIndex', () => {
  it('is between the stops the tapped section lies between', () => {
    expect(indexAt(50, 4)).toBe(1);
    expect(indexAt(96, 50)).toBe(2);
  });

  it('is right after the start, and before the destination, at the ends of the line', () => {
    expect(indexAt(0, 0)).toBe(1);
    expect(indexAt(100, 100)).toBe(2);
  });

  it('is last off the line, beside it or beyond its end', () => {
    expect(indexAt(50, 10)).toBe(1);
    expect(indexAt(50, 11)).toBe(3);
    expect(indexAt(-11, 0)).toBe(3);
    expect(indexAt(100, 111)).toBe(3);
    expect(indexAt(-6, -6)).toBe(1);
  });

  it('is last without a route', () => {
    expect(indexAt(50, 0, { line: [] })).toBe(3);
    expect(indexAt(0, 0, { line: [START] })).toBe(3);
  });

  it('is last on the way home of a round trip, though it leads past the stops again', () => {
    const roundTrip = {
      line: [START, { x: 100, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 50 }, { x: 0, y: 50 }],
      stops: [START, { x: 200, y: 0 }],
    };
    expect(indexAt(150, 0, roundTrip)).toBe(1);
    expect(indexAt(100, 50, roundTrip)).toBe(2);
  });

  it('counts a stop where the ride reaches it, not where the line passed it before', () => {
    // Out and back on one road, with a stop on the way back.
    const line = [
      START,
      { x: 50, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 30 },
      { x: 50, y: 30 },
      { x: 50, y: 2 },
      { x: 50, y: -60 },
    ];
    const stops = [START, { x: 100, y: 0 }, { x: 50, y: 0 }, { x: 50, y: -60 }];
    expect(indexAt(75, 30, { line, stops })).toBe(2);
    expect(indexAt(50, -40, { line, stops })).toBe(3);
  });

  it('finds the section wherever the line lies on the map', () => {
    const line = [
      { x: 300, y: 200 },
      { x: 340, y: 260 },
      { x: 400, y: 240 },
    ];
    expect(indexAt(320, 230, { line, stops: line })).toBe(1);
    expect(indexAt(370, 250, { line, stops: line })).toBe(2);
    expect(indexAt(320, 250, { line, stops: line })).toBe(3);
  });
});

describe('shareAlongSegment', () => {
  const from = { x: 10, y: 10 };
  const to = { x: 30, y: 50 };
  const share = (x, y) => shareAlongSegment({ x, y }, from, to);

  it('is how far along the nearest place is', () => {
    expect(share(15, 20)).toBe(0.25);
    expect(share(19, 18)).toBe(0.25);
    expect(share(0, 0)).toBe(0);
    expect(share(40, 70)).toBe(1);
  });

  it('is the start of a segment without a length', () => {
    expect(shareAlongSegment({ x: 5, y: 5 }, from, from)).toBe(0);
  });
});
