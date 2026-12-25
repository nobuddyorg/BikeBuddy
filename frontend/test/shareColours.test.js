import { describe, it, expect } from 'vitest';
import { LINE_COLOURS } from '../src/lib/lineColours.js';
import { brightColour, GROUND } from '../src/lib/shareColours.js';
import { contrast, smallestDifference } from './colourSight.js';

const BRIGHT = LINE_COLOURS.map(brightColour);

describe('brightColour', () => {
  it('answers a shade for each colour of the map, told from its neighbours', () => {
    expect(brightColour('#1d4ed8')).toBe('#60a5fa');
    expect(new Set(BRIGHT).size).toBe(7);
    expect(smallestDifference(BRIGHT, 'full')).toBeGreaterThanOrEqual(15);
  });

  it.each(['protanopia', 'deuteranopia'])('told from its neighbours with %s', (sight) => {
    expect(smallestDifference(BRIGHT, sight)).toBeGreaterThanOrEqual(8);
  });

  it.each(BRIGHT)('stands out from the ground, as does a dark number on its disc: %s', (colour) => {
    expect(contrast(colour, GROUND)).toBeGreaterThanOrEqual(4.5);
  });
});
