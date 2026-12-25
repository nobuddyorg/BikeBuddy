import { describe, it, expect } from 'vitest';
import {
  hasNoPoints,
  routePointSets,
  segmentsOf,
  selectionKey,
  tourOfPoints,
} from '../src/lib/routes.js';

describe('routePointSets', () => {
  it('keeps one point list per tour, empty when not loaded', () => {
    expect(routePointSets([{ heatmapData: [[1, 2]] }, {}])).toEqual([[[1, 2]], []]);
  });

  it('keeps one point list per segment, so two rides of one tour are never joined (#552)', () => {
    const tour = {
      heatmapData: [
        [1, 1],
        [1, 2],
        [5, 5],
        [5, 6],
      ],
      segmentStarts: [2],
    };

    expect(routePointSets([tour, { heatmapData: [[9, 9]] }])).toEqual([
      [
        [1, 1],
        [1, 2],
      ],
      [
        [5, 5],
        [5, 6],
      ],
      [[9, 9]],
    ]);
  });

  it('hands back the same sets for an unchanged track, and new ones for a replaced track', () => {
    const tour = { heatmapData: [[1, 1]] };
    const [first] = routePointSets([tour]);

    expect(routePointSets([tour])[0]).toBe(first);
    tour.heatmapData = [[1, 1]];
    expect(routePointSets([tour])[0]).not.toBe(first);
  });
});

describe('tourOfPoints', () => {
  it('finds the tour any of the drawn point sets belongs to', () => {
    const other = { id: 'other', heatmapData: [[1, 1]] };
    const twoRides = {
      id: 'two',
      heatmapData: [
        [1, 1],
        [2, 2],
      ],
      segmentStarts: [1],
    };
    const [first, second] = routePointSets([twoRides]);

    expect(tourOfPoints([other, twoRides], first)).toBe(twoRides);
    expect(tourOfPoints([other, twoRides], second)).toBe(twoRides);
    expect(tourOfPoints([other], first)).toBeUndefined();
  });

  it('still knows the drawn points after the tour got its track again', () => {
    const tour = { id: 'refetched', heatmapData: [[1, 1]] };
    const [drawn] = routePointSets([tour]);
    tour.heatmapData = [[1, 1]];

    expect(tourOfPoints([tour], drawn)).toBe(tour);
  });
});

describe('segmentsOf', () => {
  it('cuts the points at each segment start', () => {
    expect(segmentsOf(['a', 'b', 'c', 'd'], [1, 3])).toEqual([['a'], ['b', 'c'], ['d']]);
  });

  it('answers one list without starts, and one empty list for no points', () => {
    expect(segmentsOf(['a', 'b'], [])).toEqual([['a', 'b']]);
    expect(segmentsOf([], [])).toEqual([[]]);
  });
});

describe('hasNoPoints', () => {
  it('is true only when every list is empty', () => {
    expect(hasNoPoints([[], []])).toBe(true);
    expect(hasNoPoints([[], [[1, 2]]])).toBe(false);
    expect(hasNoPoints([])).toBe(true);
  });
});

describe('selectionKey', () => {
  it('ignores the order ids were selected in', () => {
    expect(selectionKey(new Set(['b', 'a']))).toBe(selectionKey(['a', 'b']));
    expect(selectionKey(['b', 'a'])).toBe('a,b');
  });

  it('tells different selections apart', () => {
    expect(selectionKey(['a'])).not.toBe(selectionKey(['a', 'b']));
  });
});
