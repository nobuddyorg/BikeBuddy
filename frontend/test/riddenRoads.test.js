import { describe, expect, it } from 'vitest';
import { riddenLines } from '../src/lib/riddenRoads.js';

const straight = (length, lat = 48) =>
  Array.from({ length }, (_, index) => [lat, 7 + index / 1000]);
const lengthsOf = (lines) => lines.map(({ length }) => length);

describe('roads already ridden', () => {
  it('are none without a ride', () => {
    expect(riddenLines([], { mostPoints: 20_000 })).toEqual([]);
  });

  it('are the lines themselves as long as there is room, without those that are none', () => {
    const lines = [straight(60), straight(1), [], straight(2), straight(38)];
    const shown = riddenLines(lines, { mostPoints: 100 });
    expect(shown).toEqual([lines[0], lines[3], lines[4]]);
    expect(shown[0]).toBe(lines[0]);
  });

  it('are thinned out together beyond that, and keep their shape', () => {
    const corner = [...straight(50), [48.5, 7.049], [48.5, 7.2]];
    const shown = riddenLines([corner, straight(148)], { mostPoints: 24 });
    // Each has its two ends, and the other 20 points go by length.
    expect(lengthsOf(shown)).toEqual([2 + 5, 2 + 14]);
    expect(shown[0]).toContainEqual([48.5, 7.049]);
    expect([shown[1][0], shown[1].at(-1)]).toEqual([straight(148)[0], straight(148)[147]]);
  });

  it('leave out the last of more lines than there is room for', () => {
    const lines = [1, 2, 3, 4].map((lat) => straight(5, lat));
    const shown = riddenLines(lines, { mostPoints: 7 });
    expect(lengthsOf(shown)).toEqual([2, 2, 2]);
    expect(shown.map(([[lat]]) => lat)).toEqual([1, 2, 3]);
  });
});
