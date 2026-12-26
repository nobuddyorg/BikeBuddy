import { describe, it, expect } from 'vitest';
import { crowdedSpots, discSpots, spreadDiscs } from '../src/lib/lineDiscs.js';

const part = (...points) => points.map(([x, y]) => ({ x, y }));

describe('discSpots', () => {
  it('starts in the middle of the line and goes outwards by its length', () => {
    const line = part([0, 0], [100, 0]);
    const spots = discSpots([line]);
    expect(spots.map(({ x }) => Math.round(x))).toEqual([50, 36, 64, 24, 76, 12, 88]);
    expect(spots.every(({ y }) => y === 0)).toBe(true);
  });

  it('counts the way, not the points or the straight line', () => {
    // 10 out in small steps, then 30 up.
    const line = part([0, 0], [2, 0], [4, 0], [6, 0], [8, 0], [10, 0], [10, 30]);
    const [middle, before] = discSpots([line]);
    expect(middle).toEqual({ x: 10, y: 10 });
    expect(before.x).toBe(10);
    expect(before.y).toBeCloseTo(4.4, 5);
  });

  it('is on a point of the line that lies right there', () => {
    expect(discSpots([part([0, 0], [4, 3], [8, 6])])[0]).toEqual({ x: 4, y: 3 });
  });

  it('is on the longest part', () => {
    const short = part([0, 0], [10, 0]);
    const long = part([0, 50], [40, 50]);
    expect(discSpots([short, long])[0]).toEqual({ x: 20, y: 50 });
    expect(discSpots([long, short])[0]).toEqual({ x: 20, y: 50 });
  });

  it('is on the first of two parts of one length', () => {
    expect(discSpots([part([0, 0], [10, 0]), part([0, 50], [10, 50])])[0]).toEqual({ x: 5, y: 0 });
  });

  it('is where a ride stood still all the time', () => {
    expect(discSpots([part([5, 6], [5, 6])])[0]).toEqual({ x: 5, y: 6 });
  });

  it('is nowhere without a line', () => {
    expect(discSpots([])).toEqual([]);
    expect(discSpots([[], part([1, 1])])).toEqual([]);
  });
});

describe('spreadDiscs', () => {
  const spots = (...xs) => part(...xs.map((x) => [x, 0]));
  const placed = (...lines) =>
    spreadDiscs({ spots: lines, room: 30 }).map(({ place: { x }, isCrowded }) => ({
      x,
      isCrowded,
    }));
  const spread = (...lines) => placed(...lines).map(({ x }) => x);

  it('gives every line its best place while there is room', () => {
    expect(spread(spots(0, 100), spots(30, 200))).toEqual([0, 30]);
  });

  it('moves a number that would hide another', () => {
    expect(spread(spots(0, 100), spots(29, 60, 90))).toEqual([0, 60]);
    // Clear of every number there is, not only of the last one.
    expect(spread(spots(0), spots(100), spots(10, 110, 200))).toEqual([0, 100, 200]);
  });

  it('takes the place with the most room where none has enough', () => {
    expect(spread(spots(0), spots(5, 20, 10))).toEqual([0, 20]);
  });

  it('is crowded where even the most room is less than half', () => {
    expect(placed(spots(0), spots(5, 15, 10))).toEqual([
      { x: 0, isCrowded: false },
      { x: 15, isCrowded: false },
    ]);
    expect(placed(spots(0), spots(5, 14, 10))).toEqual([
      { x: 0, isCrowded: false },
      { x: 14, isCrowded: true },
    ]);
  });

  it('leaves the room of a crowded number to the next', () => {
    expect(placed(spots(0), spots(10), spots(20))).toEqual([
      { x: 0, isCrowded: false },
      { x: 10, isCrowded: true },
      { x: 20, isCrowded: false },
    ]);
  });

  it('is nothing for no lines', () => {
    expect(spreadDiscs({ spots: [], room: 30 })).toEqual([]);
  });
});

describe('places a number keeps away from', () => {
  const spots = (...xs) => part(...xs.map((x) => [x, 0]));
  const placed = (lines, keepFree) =>
    spreadDiscs({ spots: lines, room: 30, keepFree }).map(({ place, isCrowded }) => [
      place.x,
      isCrowded,
    ]);

  it('move it', () => {
    expect(placed([spots(0, 40, 80)], spots(10))).toEqual([[40, false]]);
    expect(placed([spots(0, 40, 80)], spots(10, 45))).toEqual([[80, false]]);
  });

  it('are covered where there is no room at all, but no other number is', () => {
    expect(placed([spots(0, 10)], spots(5))).toEqual([[0, false]]);
    expect(placed([spots(0), spots(5, 20)], spots(20, 5))).toEqual([
      [0, false],
      [20, false],
    ]);
  });

  it('are left half free if that is all there is', () => {
    expect(placed([spots(0, 10)], spots(-5))).toEqual([[10, false]]);
    expect(placed([spots(0, 10)], spots(-4))).toEqual([[0, false]]);
  });
});

describe('crowdedSpots', () => {
  const crowded = ({ spots, taken = [] }) =>
    crowdedSpots({
      spots: part(...spots.map((x) => [x, 0])),
      taken: part(...taken.map((x) => [x, 0])),
      room: 30,
    });

  it('has those with something close, the first ones first', () => {
    expect(crowded({ spots: [0, 30, 59, 60] })).toEqual([false, false, true, false]);
  });

  it('counts what is there anyway', () => {
    expect(crowded({ spots: [0, 40], taken: [29] })).toEqual([true, true]);
    expect(crowded({ spots: [0, 60], taken: [30] })).toEqual([false, false]);
  });
});
