import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { darkenTiles } from '../src/lib/darkTiles.js';

// Issue #843: on the dark map the rider cannot tell water from land. The whole change is the CSS
// filter of .map-tiles-dark, so it is run here over the colours OpenStreetMap paints, and what
// comes out is judged, as Filter Effects Level 1 defines the functions.

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(here, '../src/css/tours-and-map.css'), 'utf8');

const OSM_WATER = [170, 211, 223]; // #aad3df
const OSM_LAND = [242, 239, 233]; // #f2efe9
const OSM_FOREST = [173, 209, 158]; // #add19e

const filter = source.match(/\.map-tiles-dark\s*{[^}]*filter:\s*([^;]+);/)?.[1];
if (!filter) throw new Error('.map-tiles-dark no longer sets a filter in tours-and-map.css');

/** One filter step over channels of 0 to 1, as Filter Effects Level 1 defines it. */
function step([r, g, b], name, amount) {
  switch (name) {
    case 'grayscale': {
      const grey = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      return [grey, grey, grey];
    }
    case 'invert':
      return [1 - r, 1 - g, 1 - b];
    case 'hue-rotate': {
      const t = (amount * Math.PI) / 180;
      const cos = Math.cos(t);
      const sin = Math.sin(t);
      return [
        (0.213 + cos * 0.787 - sin * 0.213) * r +
          (0.715 - cos * 0.715 - sin * 0.715) * g +
          (0.072 - cos * 0.072 + sin * 0.928) * b,
        (0.213 - cos * 0.213 + sin * 0.143) * r +
          (0.715 + cos * 0.285 + sin * 0.14) * g +
          (0.072 - cos * 0.072 - sin * 0.283) * b,
        (0.213 - cos * 0.213 - sin * 0.787) * r +
          (0.715 - cos * 0.715 + sin * 0.715) * g +
          (0.072 + cos * 0.928 + sin * 0.072) * b,
      ];
    }
    case 'saturate':
      return [
        (0.213 + 0.787 * amount) * r + (0.715 - 0.715 * amount) * g + (0.072 - 0.072 * amount) * b,
        (0.213 - 0.213 * amount) * r + (0.715 + 0.285 * amount) * g + (0.072 - 0.072 * amount) * b,
        (0.213 - 0.213 * amount) * r + (0.715 - 0.715 * amount) * g + (0.072 + 0.928 * amount) * b,
      ];
    case 'brightness':
      return [r * amount, g * amount, b * amount];
    case 'contrast':
      return [(r - 0.5) * amount + 0.5, (g - 0.5) * amount + 0.5, (b - 0.5) * amount + 0.5];
    default:
      throw new Error(`the test does not know the filter step ${name}`);
  }
}

/** The whole chain, from channels of 0 to 255 back to channels of 0 to 255. */
const darkened = (channels) =>
  filter
    .trim()
    .split(/\s+(?=[a-z-]+\()/)
    .reduce(
      (channels, function_) => {
        const [, name, argument] = function_.match(/^([a-z-]+)\((.+)\)$/);
        return step(channels, name, parseFloat(argument));
      },
      channels.map((channel) => channel / 255),
    )
    .map((channel) => Math.round(channel * 255));

describe('the dark map tiles', () => {
  it('leaves water blue, which greyscale flattened into the grey of the land (#843)', () => {
    const [red, , blue] = darkened(OSM_WATER);
    expect(blue - red).toBeGreaterThanOrEqual(15);
  });

  it('tells water from forest, whose greys the old filter laid upon each other', () => {
    const [, , water] = darkened(OSM_WATER);
    const [, , forest] = darkened(OSM_FOREST);
    expect(Math.abs(water - forest)).toBeGreaterThanOrEqual(20);
  });

  it('keeps the land dark and without a colour of its own', () => {
    const [red, green, blue] = darkened(OSM_LAND);
    expect(Math.max(red, green, blue)).toBeLessThanOrEqual(32);
    expect(Math.max(red, green, blue) - Math.min(red, green, blue)).toBeLessThanOrEqual(4);
  });

  it('are as dark on the picture to share, which no canvas filter darkens in Safari', () => {
    for (const colour of [OSM_WATER, OSM_LAND, OSM_FOREST, [255, 255, 255], [200, 40, 90]]) {
      const pixels = new Uint8ClampedArray([1, 2, 3, 0, ...colour, 128]);
      darkenTiles(pixels);
      const expected = darkened(colour);
      [...pixels.slice(4, 7)].forEach((channel, index) =>
        expect(Math.abs(channel - expected[index])).toBeLessThanOrEqual(1),
      );
      // How much a tile covers stays as it was.
      expect([pixels[3], pixels[7]]).toEqual([0, 128]);
    }
  });
});
