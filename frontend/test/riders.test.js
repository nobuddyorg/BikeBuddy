import { describe, it, expect } from 'vitest';
import {
  MORE_SPACE_BYTES,
  byUsedSpace,
  fromMegabytes,
  spaceOf,
  toMegabytes,
  usedFraction,
} from '../src/lib/riders.js';

const MEGABYTE = 1024 * 1024;
const rider = (changes) => ({
  name: 'Ada',
  usedBytes: 10 * MEGABYTE,
  moreSpace: false,
  isAdmin: false,
  ...changes,
});

describe('usedFraction', () => {
  it('is the used part of the space', () => {
    expect(usedFraction({ usedBytes: 50, limitBytes: 200 })).toBe(0.25);
  });

  it('stays at 1 for whoever had stored more before the limit came down', () => {
    expect(usedFraction({ usedBytes: 300, limitBytes: 200 })).toBe(1);
  });
});

describe('spaceOf', () => {
  const spaceLimitBytes = 250 * MEGABYTE;

  it('is what everybody has', () => {
    expect(spaceOf({ rider: rider(), spaceLimitBytes })).toEqual({
      usedBytes: 10 * MEGABYTE,
      limitBytes: spaceLimitBytes,
    });
  });

  it.each([{ moreSpace: true }, { isAdmin: true }])('is 5 GB for a rider with %o', (changes) => {
    expect(spaceOf({ rider: rider(changes), spaceLimitBytes }).limitBytes).toBe(
      5 * 1024 * MEGABYTE,
    );
    expect(MORE_SPACE_BYTES).toBe(5 * 1024 * MEGABYTE);
  });
});

describe('byUsedSpace', () => {
  it('puts whoever uses the most first, and leaves the given list alone', () => {
    const riders = [3, 7, 5].map((usedBytes) => rider({ usedBytes }));

    expect(byUsedSpace(riders).map(({ usedBytes }) => usedBytes)).toEqual([7, 5, 3]);
    expect(riders.map(({ usedBytes }) => usedBytes)).toEqual([3, 7, 5]);
  });
});

describe('megabytes', () => {
  it('turns bytes into whole megabytes and back', () => {
    expect(toMegabytes(250 * MEGABYTE)).toBe(250);
    expect(toMegabytes(250.6 * MEGABYTE)).toBe(251);
    expect(fromMegabytes(250)).toBe(250 * MEGABYTE);
  });
});
