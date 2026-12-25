import { describe, it, expect } from 'vitest';
import {
  clampSwipe,
  dropIndex,
  edgeScrollSpeed,
  exceedsTolerance,
  isDoubleTap,
  isVerticalIntent,
} from '../src/lib/gestures.js';

describe('isVerticalIntent', () => {
  it('reads a mostly vertical drag as a scroll', () => {
    expect(isVerticalIntent({ dx: 3, dy: -10 })).toBe(true);
  });

  it('reads a horizontal or exactly diagonal drag as a swipe', () => {
    expect(isVerticalIntent({ dx: -10, dy: 3 })).toBe(false);
    expect(isVerticalIntent({ dx: 5, dy: 5 })).toBe(false);
  });
});

describe('clampSwipe', () => {
  it('follows the finger to the right, up to the limit', () => {
    expect(clampSwipe({ dx: 30, maxDx: 100 })).toBe(30);
    expect(clampSwipe({ dx: 300, maxDx: 100 })).toBe(100);
  });

  it('never moves the row to the left', () => {
    expect(clampSwipe({ dx: -30, maxDx: 100 })).toBe(0);
  });
});

describe('exceedsTolerance', () => {
  it('measures the straight-line distance', () => {
    expect(exceedsTolerance({ dx: 6, dy: 8, tolerancePx: 10 })).toBe(false);
    expect(exceedsTolerance({ dx: 6, dy: 8.1, tolerancePx: 10 })).toBe(true);
  });
});

describe('isDoubleTap', () => {
  const first = { x: 100, y: 100, time: 1000 };

  it('takes two quick taps on one spot for one', () => {
    expect(isDoubleTap({ first, second: { x: 112, y: 116, time: 1300 } })).toBe(true);
  });

  it('leaves a later tap on the spot alone', () => {
    expect(isDoubleTap({ first, second: { x: 100, y: 100, time: 1301 } })).toBe(false);
  });

  it('leaves a quick tap elsewhere alone, in either direction', () => {
    expect(isDoubleTap({ first, second: { x: 121, y: 100, time: 1100 } })).toBe(false);
    expect(isDoubleTap({ first, second: { x: 100, y: 79, time: 1100 } })).toBe(false);
  });
});

describe('dropIndex', () => {
  // A tall row between low ones; middles at 20, 80, 140 and 180.
  const rows = [
    { top: 0, height: 40 },
    { top: 40, height: 80 },
    { top: 120, height: 40 },
    { top: 160, height: 40 },
  ];

  it.each([
    ['stays until its lower edge is past the middle of the next', 0, 40, 0],
    ['takes the place of the next one after it', 0, 41, 1],
    ['goes past several at once', 0, 101, 2],
    ['ends at the bottom, however far it is dragged', 0, 999, 3],
    ['stays until its upper edge is past the middle of the one before', 3, -20, 3],
    ['takes the place of the one before it', 3, -21, 2],
    ['goes to the top, however far it is dragged', 3, -999, 0],
    ['from the middle goes down', 1, 21, 2],
    ['from the middle goes up', 1, -21, 0],
    ['from the middle stays', 1, 20, 1],
  ])('%s', (_, from, offset, landsAt) => {
    expect(dropIndex({ rows, from, offset })).toBe(landsAt);
  });
});

describe('edgeScrollSpeed', () => {
  const speedAt = (y) => edgeScrollSpeed({ y, top: 100, bottom: 500 });

  it('is still away from the edges', () => {
    expect(speedAt(148)).toBe(0);
    expect(speedAt(300)).toBe(0);
    expect(speedAt(452)).toBe(0);
  });

  it('grows towards the edge, upwards at the top and downwards at the bottom', () => {
    expect(speedAt(124)).toBe(-300);
    expect(speedAt(476)).toBe(300);
  });

  it('is at its fastest on the edge and beyond', () => {
    expect(speedAt(100)).toBe(-600);
    expect(speedAt(0)).toBe(-600);
    expect(speedAt(500)).toBe(600);
    expect(speedAt(900)).toBe(600);
  });
});
