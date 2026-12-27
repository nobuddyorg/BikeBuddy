import { describe, expect, it } from 'vitest';
import {
  MAP_SIZES,
  mapSizeAfterKey,
  nearestMapSize,
  nextMapSize,
  roomAroundRoute,
  startMapSize,
  TALL_SIZES,
} from '../src/lib/mapSizes.js';

describe('the size of the map', () => {
  it.each(['small', 'normal', 'large'])('is %s as it was kept, in a low window too', (stored) => {
    expect(startMapSize({ stored, windowHeight: 500 })).toBe(stored);
  });

  it.each([null, 'huge', 2])('fits the window where %s was kept', (stored) => {
    expect(startMapSize({ stored, windowHeight: 599 })).toBe('small');
    expect(startMapSize({ stored, windowHeight: 600 })).toBe('normal');
  });

  it('goes round with each tap', () => {
    const after = (sizes) => sizes.map((size) => nextMapSize({ size, sizes }));
    expect(after(MAP_SIZES)).toEqual(['normal', 'large', 'small']);
    expect(after(TALL_SIZES)).toEqual(['large', 'normal']);
  });

  it.each([
    ['ArrowUp', ['small', 'small', 'normal']],
    ['ArrowDown', ['normal', 'large', 'large']],
    ['Home', ['small', 'small', 'small']],
    ['End', ['large', 'large', 'large']],
    ['Enter', [undefined, undefined, undefined]],
  ])('after %s', (key, expected) => {
    expect(MAP_SIZES.map((size) => mapSizeAfterKey({ size, sizes: MAP_SIZES }, key))).toEqual(
      expected,
    );
  });

  it('gets no smaller by a key than what there is', () => {
    expect(mapSizeAfterKey({ size: 'normal', sizes: TALL_SIZES }, 'ArrowUp')).toBe('normal');
    expect(mapSizeAfterKey({ size: 'large', sizes: TALL_SIZES }, 'Home')).toBe('normal');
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
    const heights = [
      ['small', 140],
      ['normal', 300],
      ['large', 580],
    ];
    expect(nearestMapSize(height, heights)).toBe(expected);
  });
});

describe('the room around a route', () => {
  it('is clear of the buttons at the top, and more of the photo pins', () => {
    expect(roomAroundRoute({ mapHeight: 380, hasPins: false })).toEqual({ top: 56, side: 20 });
    expect(roomAroundRoute({ mapHeight: 380, hasPins: true })).toEqual({ top: 104, side: 20 });
  });

  it('leaves a low map to the line', () => {
    expect(roomAroundRoute({ mapHeight: 200, hasPins: true }).top).toBe(80);
    expect(roomAroundRoute({ mapHeight: 100, hasPins: true }).top).toBe(56);
    expect(roomAroundRoute({ mapHeight: 100, hasPins: false }).top).toBe(56);
  });
});
