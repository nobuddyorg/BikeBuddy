import { describe, it, expect } from 'vitest';
import { LINE_COLOURS, lineAmong, lineColour } from '../src/lib/lineColours.js';
import { contrast, difference, smallestDifference } from './colourSight.js';

const OSM_LAND = '#f2efe9';
const OSM_FOREST = '#add19e';

describe('LINE_COLOURS', () => {
  it('calculates contrast and difference right for colours whose values are known', () => {
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
    expect(difference({ one: '#ffffff', other: '#000000', sight: 'full' })).toBeCloseTo(100, 1);
    // Red and green are what red-green colour blindness brings together.
    const redGreen = { one: '#c62828', other: '#5b7f1c' };
    const full = difference({ ...redGreen, sight: 'full' });
    expect(difference({ ...redGreen, sight: 'deuteranopia' })).toBeLessThan(full / 2);
  });

  it('are seven different ones, told apart from their neighbours at a glance', () => {
    expect(new Set(LINE_COLOURS).size).toBe(7);
    expect(smallestDifference(LINE_COLOURS, 'full')).toBeGreaterThanOrEqual(15);
  });

  it.each(['protanopia', 'deuteranopia'])('are told from their neighbours with %s', (sight) => {
    expect(smallestDifference(LINE_COLOURS, sight)).toBeGreaterThanOrEqual(8);
  });

  it.each(LINE_COLOURS)(
    'stands out from the map, and a white number from its disc: %s',
    (colour) => {
      expect(contrast(colour, OSM_LAND)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colour, OSM_FOREST)).toBeGreaterThanOrEqual(3);
      expect(contrast(colour, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    },
  );
});

describe('lineColour', () => {
  it('gives the colours out in order, then again dashed, then again', () => {
    expect(lineColour(0)).toEqual({ colour: '#1d4ed8', dashed: false });
    expect(lineColour(6)).toEqual({ colour: '#be123c', dashed: false });
    expect(lineColour(7)).toEqual({ colour: '#1d4ed8', dashed: true });
    expect(lineColour(13)).toEqual({ colour: '#be123c', dashed: true });
    expect(lineColour(14)).toEqual({ colour: '#1d4ed8', dashed: false });
  });

  it('never gives two neighbours one colour, however many there are', () => {
    for (let index = 0; index < 200; index += 1) {
      expect(lineColour(index).colour).not.toBe(lineColour(index + 1).colour);
    }
  });
});

describe('lineAmong', () => {
  it('numbers a line by its place, with the colour of that place', () => {
    const ids = new Set(['a', 'b']);
    expect(lineAmong(ids, 'a')).toEqual({ number: 1, ...lineColour(0) });
    expect(lineAmong(ids, 'b')).toEqual({ number: 2, ...lineColour(1) });
  });
});
