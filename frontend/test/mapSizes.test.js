import { describe, expect, it } from 'vitest';
import { asMapSize, mapSizeAfterKey, nearestMapSize, nextMapSize } from '../src/lib/mapSizes.js';

describe('the size of the map', () => {
  it.each(['small', 'normal', 'large'])('is %s as it was kept', (size) => {
    expect(asMapSize(size)).toBe(size);
  });

  it.each([null, 'huge', 2])('is normal where %s was kept', (stored) => {
    expect(asMapSize(stored)).toBe('normal');
  });

  it('goes round with each tap', () => {
    expect(['small', 'normal', 'large'].map(nextMapSize)).toEqual(['normal', 'large', 'small']);
  });

  it.each([
    ['ArrowUp', ['small', 'small', 'normal']],
    ['ArrowDown', ['normal', 'large', 'large']],
    ['Home', ['small', 'small', 'small']],
    ['End', ['large', 'large', 'large']],
    ['Enter', [undefined, undefined, undefined]],
  ])('after %s', (key, expected) => {
    expect(['small', 'normal', 'large'].map((size) => mapSizeAfterKey(size, key))).toEqual(
      expected,
    );
  });

  it.each([
    [0, 'small'],
    [219, 'small'],
    [220, 'small'],
    [221, 'normal'],
    [439, 'normal'],
    [441, 'large'],
    [900, 'large'],
  ])('snaps from %i pixels to the nearest', (height, expected) => {
    expect(nearestMapSize(height, { small: 140, normal: 300, large: 580 })).toBe(expected);
  });
});
