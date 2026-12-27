import { describe, expect, it } from 'vitest';
import { shareRidden, shareTwice } from '../src/lib/loopRoads.js';

const KM = 1 / 111.195;
const KM_EAST = KM / Math.cos((48 * Math.PI) / 180);
/** Kilometres north and east of a place at 48° north. */
const at = (north, east) => [48 + north * KM, 7 + east * KM_EAST];

const SQUARE = [at(0, 0), at(3, 0), at(3, 3), at(0, 3), at(0, 0)];

describe('how much of a loop is ridden twice', () => {
  it('is nothing round a square and all of it there and back', () => {
    // But for the corner in which it begins and ends.
    expect(shareTwice(SQUARE)).toBeCloseTo(0.06 / 12, 5);
    // But for the kilometre round the far end, which may as well be a hairpin.
    expect(shareTwice([at(0, 0), at(10, 0), at(0, 0)])).toBeCloseTo(0.95, 2);
  });

  it('counts by length, whatever the points are', () => {
    // 4 km out and back of 20 km in all, with many points in the round part.
    const there = [at(0, 0), at(0, 2)];
    const round = Array.from({ length: 31 }, (_, step) => at(step / 10, 2));
    const loop = [...there, ...round, at(3, 7), at(0, 7), at(0, 0)];
    // 2 km there, 3 up, 5 across, 3 down, 7 back of which 2 are known by then.
    expect(shareTwice(loop)).toBeCloseTo(4 / 20, 2);
  });

  it('takes a road beside it for another one', () => {
    const backBeside = (metres) => [at(0, 0), at(6, 0), at(6, metres / 1000), at(0, metres / 1000)];
    expect(shareTwice(backBeside(25))).toBeGreaterThan(0.85);
    expect(shareTwice(backBeside(-25))).toBeGreaterThan(0.85);
    expect(shareTwice(backBeside(30))).toBeGreaterThan(0.85);
    expect(shareTwice(backBeside(33))).toBe(0);
    // Eastwards, and back on the other side of the first way.
    expect(shareTwice([at(0, 0), at(0, 6), at(-0.025, 6), at(-0.025, 0)])).toBeGreaterThan(0.85);
  });

  it('takes a hairpin for no way back', () => {
    // Up one arm of 480 m and down the other, 20 m beside it.
    const hairpin = [at(0, 0), at(0.48, 0), at(0.48, 0.02), at(0, 0.02), at(0, 5)];
    expect(shareTwice(hairpin)).toBe(0);
  });

  it('counts the way back from more than a kilometre on', () => {
    // Twenty pieces each way, 25 m apart: the fourth is met again after 1,000 m, the third after 1,059 m.
    const lengthKm = (20 * 0.975) / 33;
    const loop = [at(0, 0), at(lengthKm, 0), at(lengthKm, 0.025), at(0, 0.025)];
    expect(shareTwice(loop)).toBeCloseTo((6 * 0.975) / 33 / (2 * lengthKm + 0.025), 3);
  });

  it('is nothing of a loop that never leaves its place', () => {
    expect(shareTwice([at(0, 0), at(0, 0)])).toBe(0);
  });
});

describe('how much of a loop the rider knows', () => {
  it('is what lies along earlier rides', () => {
    expect(shareRidden(SQUARE, [])).toBe(0);
    expect(shareRidden(SQUARE, [SQUARE])).toBe(1);
    expect(shareRidden(SQUARE, [[at(-3, 0), at(6, 0)]])).toBeCloseTo(0.25 + 0.2 / 12, 2);
    expect(shareRidden(SQUARE, [[at(-3, 9), at(6, 9)]])).toBe(0);
  });

  it('is found on any of several rides, near enough for an outline', () => {
    const beside = (metres) => [at(0, metres / 1000), at(3, metres / 1000)];
    const north = [at(3.05, 0), at(3.05, 3)];
    expect(shareRidden(SQUARE, [beside(-90), north])).toBeCloseTo(0.5, 1);
    expect(shareRidden(SQUARE, [beside(-110)])).toBe(0);
  });
});
