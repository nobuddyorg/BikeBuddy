import fc from 'fast-check';
import { beforeEach, describe, expect, it } from 'vitest';
import { isInside, pixelAt, sectionFor, stillShows } from '../src/lib/rainSection.js';

const VOSGES = { south: 47.5, west: 6, north: 50.5, east: 9 };
const WORLD_METRES = 20037508;

const metresOf = (view) => Object.values(sectionFor(view).metres);
const widthOf = ({ west, east }) => east - west;

describe('the section of a picture', () => {
  it('is a fifth larger than the map on each side', () => {
    const section = sectionFor(VOSGES);
    expect(section.west).toBeCloseTo(5.4, 4);
    expect(section.east).toBeCloseTo(9.6, 4);
    expect(section.south).toBeCloseTo(46.879, 2);
    expect(section.north).toBeCloseTo(51.082, 2);
  });

  it('is in whole metres of the web map', () => {
    expect(metresOf({ south: 0, west: 0, north: 10, east: 10 })).toEqual([
      -222639, -223778, 1335834, 1342668,
    ]);
  });

  it('has 512 pixels on its longer side, in the shape of the map', () => {
    const wide = sectionFor({ south: -10, west: -40, north: 10, east: 40 });
    const tall = sectionFor({ south: -40, west: -10, north: 40, east: 10 });
    expect([wide.width, wide.height]).toEqual([512, 129]);
    expect([tall.width, tall.height]).toEqual([117, 512]);
  });

  it('ends where the world does', () => {
    const metres = metresOf({ south: -89, west: -170, north: 89, east: 175 });
    expect(metres).toEqual([-WORLD_METRES, -WORLD_METRES, WORLD_METRES, WORLD_METRES]);
    expect(sectionFor({ south: -89, west: -170, north: 89, east: 175 }).east).toBeCloseTo(180, 3);
  });

  it.each([-360, 360, 720])('is on the first world map when dragged by %i degrees', (turn) => {
    const { south, west, north, east } = VOSGES;
    const dragged = { south, west: west + turn, north, east: east + turn };
    expect(sectionFor(dragged)).toEqual(sectionFor(VOSGES));
    expect(stillShows(sectionFor(VOSGES), dragged)).toBe(true);
  });
});

describe('a section', () => {
  let section;
  beforeEach(() => {
    section = sectionFor(VOSGES);
  });

  it.each([
    ['the same view', VOSGES, true],
    ['a small move', { south: 47.9, west: 6.5, north: 50.9, east: 9.5 }, true],
    ['one zoom level closer', { south: 48.2, west: 6.8, north: 49.7, east: 8.3 }, true],
    ['very close', { south: 48.5, west: 7, north: 49.5, east: 8 }, false],
    ['a move to the east', { ...VOSGES, west: 7, east: 10 }, false],
    ['a move to the west', { ...VOSGES, west: 5, east: 8 }, false],
    ['a move to the north', { ...VOSGES, north: 52 }, false],
    ['a move to the south', { ...VOSGES, south: 46 }, false],
  ])('after %s', (_, view, expected) => {
    expect(stillShows(section, view)).toBe(expected);
  });

  it('is still enough at exactly four times the width', () => {
    const whole = { ...section, west: 0, east: 8 };
    expect(stillShows(whole, { ...VOSGES, west: 1, east: 3 })).toBe(true);
    expect(stillShows(whole, { ...VOSGES, west: 1, east: 2.99 })).toBe(false);
  });

  it('includes its own edges', () => {
    expect(isInside(VOSGES, VOSGES)).toBe(true);
  });
});

describe('the pixel of a place', () => {
  let section;
  beforeEach(() => {
    section = sectionFor({ south: -10, west: -40, north: 10, east: 40 });
  });

  it('counts row by row from the north-west', () => {
    const { width, height } = section;
    const north = section.north - 0.01;
    expect(pixelAt(section, { lat: north, lon: section.west + 0.01 })).toBe(0);
    expect(pixelAt(section, { lat: north, lon: section.east - 0.01 })).toBe(width - 1);
    expect(pixelAt(section, { lat: section.south + 0.01, lon: section.east - 0.01 })).toBe(
      width * height - 1,
    );
    expect(pixelAt(section, { lat: 0, lon: 0 })).toBe(Math.floor(height / 2) * width + width / 2);
  });

  it.each([
    ['west', { lat: 0, lon: -56.1 }],
    ['east', { lat: 0, lon: 56.1 }],
    ['north', { lat: 14.1, lon: 0 }],
    ['south', { lat: -14.1, lon: 0 }],
  ])('is none in the %s of it', (_, place) => {
    expect(pixelAt(section, place)).toBe(-1);
  });

  it('is none on its eastern and southern edge', () => {
    const plain = {
      ...{ width: 10, height: 10 },
      metres: { minX: -1000, minY: 0, maxX: 0, maxY: 1000 },
    };
    expect(pixelAt(plain, { lat: 0.0045, lon: 0 })).toBe(-1);
    expect(pixelAt(plain, { lat: 0, lon: -0.0045 })).toBe(-1);
    expect(pixelAt(plain, { lat: 0.0089, lon: -0.0089 })).toBe(0);
  });

  it('is in every section that shows the place', () => {
    const view = fc
      .record({
        south: fc.double({ min: -80, max: 75, noNaN: true }),
        west: fc.double({ min: -180, max: 170, noNaN: true }),
        tall: fc.double({ min: 0.05, max: 5, noNaN: true }),
        wide: fc.double({ min: 0.05, max: 10, noNaN: true }),
      })
      .map(({ south, west, tall, wide }) => ({
        ...{ south, west, north: south + tall, east: west + wide },
      }));
    const share = fc.double({ min: 0.001, max: 0.999, noNaN: true });
    fc.assert(
      fc.property(view, share, share, (shown, across, up) => {
        const place = {
          lat: shown.south + up * (shown.north - shown.south),
          lon: shown.west + across * widthOf(shown),
        };
        const asked = sectionFor(shown);
        const pixel = pixelAt(asked, place);
        expect(Math.max(asked.width, asked.height)).toBe(512);
        expect(pixel).toBeGreaterThanOrEqual(0);
        expect(pixel).toBeLessThan(asked.width * asked.height);
        // Back to degrees, no further away than a pixel.
        const column = pixel % asked.width;
        const lon = asked.west + ((column + 0.5) * widthOf(asked)) / asked.width;
        expect(Math.abs(lon - place.lon)).toBeLessThanOrEqual(widthOf(asked) / asked.width);
      }),
    );
  });
});
