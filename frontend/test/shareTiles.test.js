import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { tileGrid } from '../src/lib/shareTiles.js';
import { mapTransform } from '../src/lib/shareLayout.js';

// The grid of tiles behind the lines: its zoom, where every tile lands, and that a place of the
// earth lands where the lines put it. Written against the WMTS grid, so that a change to the
// module's arithmetic shows against the spec.

const TILE_PX = 256;
const FULL_TURN = 2 * Math.PI;
const RAD = Math.PI / 180;
const MAP = { x: 60, y: 100, width: 960, height: 800 };
// The pixels a radian takes at a zoom when the tiles are drawn at their own size.
const scaleAt = (zoom) => 2 ** (zoom + 7) / Math.PI;
const grid = (changes = {}) =>
  tileGrid({
    transform: { turn: 0, scale: scaleAt(10), left: 60, top: 100 },
    map: MAP,
    ...changes,
  });
const TILE_URL = /^https:\/\/tile\.openstreetmap\.org\/(\d+)\/(\d+)\/(\d+)\.png$/;
const partsOf = (url) => url.match(TILE_URL).slice(1).map(Number);

describe('tileGrid', () => {
  it('chooses the zoom whose tiles the picture draws at their own size', () => {
    const { zoom, stretch, tiles } = grid();
    expect(zoom).toBe(10);
    expect(stretch).toBeCloseTo(1, 12);
    expect(tiles.every(({ side }) => Math.abs(side - TILE_PX) < 1e-9)).toBe(true);
  });

  it('lays the grid from the map corner on, in whole tiles that reach over its borders', () => {
    const { tiles } = grid();
    expect(tiles[0]).toMatchObject({ x: 60, y: 100 });
    expect(partsOf(tiles[0].url).slice(1)).toEqual([512, 512]);
    expect([...new Set(tiles.map(({ url }) => partsOf(url)[1]))]).toEqual([512, 513, 514, 515]);
    expect([...new Set(tiles.map(({ url }) => partsOf(url)[2]))]).toEqual([512, 513, 514, 515]);
    const last = tiles.at(-1);
    expect(last.x + last.side).toBeGreaterThanOrEqual(MAP.x + MAP.width - 0.5);
    expect(last.y + last.side).toBeGreaterThanOrEqual(MAP.y + MAP.height - 0.5);
    expect(tiles).toHaveLength(16);
  });

  it('puts a place of the earth where the lines put it, in its tile and in the tile', () => {
    const scale = scaleAt(11);
    const [lat, lon] = [48, 8];
    const plane = { x: lon * RAD, y: -Math.asinh(Math.tan(lat * RAD)) };
    // Wherever the plane is laid, the place is drawn at left + scale·plane.
    const placement = {
      turn: 0,
      scale,
      left: MAP.x + 300 - scale * plane.x,
      top: MAP.y + 400 - scale * plane.y,
    };
    const onTheLines = { x: placement.left + scale * plane.x, y: placement.top + scale * plane.y };
    const { zoom, tiles } = tileGrid({ transform: placement, map: MAP });
    const tile = tiles.find(
      ({ x, y, side }) =>
        x <= onTheLines.x &&
        onTheLines.x < x + side &&
        y <= onTheLines.y &&
        onTheLines.y < y + side,
    );
    const inTile = {
      x: ((onTheLines.x - tile.x) / tile.side) * TILE_PX,
      y: ((onTheLines.y - tile.y) / tile.side) * TILE_PX,
    };
    // Where the tile server itself puts the place in its bitmap, in pixels of the tile.
    const wholeAt = (planeValue) => ((planeValue + Math.PI) / FULL_TURN) * 2 ** zoom;
    expect(inTile.x).toBeCloseTo((wholeAt(plane.x) - Math.floor(wholeAt(plane.x))) * TILE_PX, 5);
    expect(inTile.y).toBeCloseTo((wholeAt(plane.y) - Math.floor(wholeAt(plane.y))) * TILE_PX, 5);
  });

  it('keeps the zoom to what a picture may ask, and says no where the tiles would be only blur', () => {
    expect(grid({ transform: { turn: 0, scale: scaleAt(1), left: 60, top: 100 } }).zoom).toBe(2);
    const tight = grid({ transform: { turn: 0, scale: scaleAt(18), left: 60, top: 100 } });
    expect(tight.zoom).toBe(17);
    expect(tight.stretch).toBeCloseTo(2, 12);
    expect(
      grid({ transform: { turn: 0, scale: scaleAt(19), left: 60, top: 100 } }),
    ).toBeUndefined();
    // A trip that never left its place: a dot is not worth a map of blur.
    expect(grid({ transform: { turn: 0, scale: 1e9, left: 60, top: 100 } })).toBeUndefined();
  });

  it('asks for no tiles where there is nothing to place', () => {
    for (const scale of [0, -1, NaN, Infinity]) {
      expect(
        tileGrid({ transform: { turn: 0, scale, left: 0, top: 0 }, map: MAP }),
      ).toBeUndefined();
    }
  });

  it('stops at the poles, where the plane is over', () => {
    const scale = scaleAt(5);
    // The map lies wholly north of 85.05°: only the grid's first row still meets the earth.
    const { tiles } = grid({
      transform: { turn: 0, scale, left: MAP.x, top: MAP.y + MAP.height + 3 * scale },
    });
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.every(({ url }) => partsOf(url)[2] === 0)).toBe(true);
  });

  it('names the columns past the grid edge as they lie on the plane, for the loader to wrap', () => {
    const scale = scaleAt(3);
    const { zoom, tiles } = grid({
      transform: { turn: 360, scale, left: MAP.x - 4 * scale, top: MAP.y },
    });
    expect(zoom).toBe(3);
    const columns = tiles.map(({ url }) => partsOf(url)[1]);
    expect(columns.at(-1) - columns[0] + 1).toBe(new Set(columns).size);
    expect(Math.min(...columns)).toBeLessThan(2 ** zoom);
    expect(tiles[0].x).toBeLessThanOrEqual(MAP.x + 0.5);
    const last = tiles.at(-1);
    expect(last.x + last.side).toBeGreaterThanOrEqual(MAP.x + MAP.width - 0.5);
  });

  it('asks for coarser tiles rather than too many, and for none rather than too coarse', () => {
    const few = grid({ mostTiles: 5 });
    expect(few.tiles.length).toBeLessThanOrEqual(5);
    expect(few.zoom).toBeLessThan(10);
    expect(few.stretch).toBeLessThanOrEqual(2);
    // Stepping down coarsens the tiles until they would be only blur: then there is no map.
    expect(grid({ mostTiles: 1 })).toBeUndefined();
    // A whole world of the least zoom is more than a picture may ask, and no coarser one exists.
    expect(
      grid({ transform: { turn: 0, scale: scaleAt(2), left: 60, top: 100 }, mostTiles: 1 }),
    ).toBeUndefined();
  });

  it('answers whatever the lines and the map are, with a bounded grid that lies over the map', () => {
    const point = fc.tuple(
      fc.double({ min: -84, max: 84, noNaN: true }),
      fc.double({ min: -179, max: 179, noNaN: true }),
    );
    const linesArb = fc
      .array(fc.array(fc.array(point, { minLength: 1 }), { minLength: 1 }), { minLength: 1 })
      .map((parts) => [{ parts }]);
    const mapArb = fc.record({
      x: fc.double({ min: 0, max: 200, noNaN: true }),
      y: fc.double({ min: 0, max: 500, noNaN: true }),
      width: fc.integer({ min: 128, max: 1080 }),
      height: fc.integer({ min: 128, max: 1920 }),
    });
    fc.assert(
      fc.property(linesArb, mapArb, (lines, map) => {
        const transform = mapTransform({ lines, map });
        const answer = tileGrid({ transform, map });
        if (!answer) return;
        const { zoom, stretch, tiles } = answer;
        for (const { url, x, y, side } of tiles) {
          const [at, column, row] = partsOf(url);
          expect(at).toBe(zoom);
          expect(column).toBeLessThan(2 ** zoom);
          expect(row).toBeLessThan(2 ** zoom);
          // Every tile is drawn near its own size, and lies over the map.
          expect(side).toBeCloseTo(TILE_PX * stretch, 6);
          expect(x < map.x + map.width && x + side > map.x).toBe(true);
          expect(y < map.y + map.height && y + side > map.y).toBe(true);
        }
      }),
    );
  });
});
