import { describe, it, expect } from 'vitest';
import { graticuleLines } from '../src/lib/shareGraticule.js';

const RADIANS = Math.PI / 180;
const MAP = { x: 60, y: 100, width: 960, height: 700 };
// The map hangs on the 8th meridian, its middle on the equator.
const transform = (pixelsPerDegree, turn = 0) => ({
  turn,
  scale: pixelsPerDegree / RADIANS,
  left: 540 - 8 * pixelsPerDegree,
  top: 450,
});
const meridiansOf = (grid) => grid.filter(({ parts: [part] }) => part[0][1] === part[1][1]);
const parallelsOf = (grid) => grid.filter(({ parts: [part] }) => part[0][0] === part[1][0]);
const pointsOf = (grid) => grid.flatMap(({ parts }) => parts.flat());

describe('graticuleLines', () => {
  it('puts the lines a power of two of a degree apart, as near as the map asks', () => {
    // A degree is 181 pixels: one of them is the nearest power of two that keeps 128 apart.
    const grid = graticuleLines({ map: MAP, transform: transform(181) });
    expect(meridiansOf(grid).map(({ parts: [part] }) => part[0][1])).toEqual([6, 7, 8, 9, 10]);
    expect(parallelsOf(grid).map(({ parts: [part] }) => part[0][0])).toEqual([-1, 0, 1]);
  });

  it('takes the coarser step when the finer one would come too near', () => {
    // A degree is 127.9 pixels, a pixel too near.
    const grid = graticuleLines({ map: MAP, transform: transform(127.9) });
    expect(meridiansOf(grid).map(({ parts: [part] }) => part[0][1])).toEqual([6, 8, 10]);
  });

  it('keeps the finer step while it still keeps its distance', () => {
    // A degree is 128.5 pixels, still far enough apart.
    const grid = graticuleLines({ map: MAP, transform: transform(128.5) });
    expect(meridiansOf(grid).map(({ parts: [part] }) => part[0][1])).toEqual([
      5, 6, 7, 8, 9, 10, 11,
    ]);
  });

  it('spreads a point every few pixels along each line', () => {
    const grid = graticuleLines({ map: MAP, transform: transform(181) });
    for (const {
      parts: [part],
    } of grid) {
      expect(part).toHaveLength(part[0][1] === part[1][1] ? 176 : 241);
    }
  });

  it('spreads them north up, evenly over the map', () => {
    const grid = graticuleLines({ map: MAP, transform: transform(181) });
    const lats = meridiansOf(grid)
      .find(({ parts: [part] }) => part[0][1] === 8)
      .parts[0].map(([lat]) => lat);
    expect(lats).toEqual([...lats].sort((one, other) => other - one));
    const scale = 181 / RADIANS;
    const spacing = lats.slice(1).map((lat, index) => {
      const y = (point) => 450 - scale * Math.asinh(Math.tan(point * RADIANS));
      return y(lat) - y(lats[index]);
    });
    for (const step of spacing) expect(step).toBeCloseTo(4, 9);
  });

  it('stays inside the map, also over the date line', () => {
    // The map spans the whole turned world: the grid keeps to degrees east of Greenwich.
    const grid = graticuleLines({ map: MAP, transform: transform(2.5, 360) });
    const lons = pointsOf(grid).map(([, lon]) => lon);
    expect(Math.min(...lons)).toBeLessThan(-170);
    expect(Math.max(...lons)).toBeGreaterThan(170);
    expect(lons.filter((lon) => Math.abs(lon) > 180)).toEqual([]);
  });

  it('counts the world only once', () => {
    const grid = graticuleLines({ map: MAP, transform: transform(0.5) });
    const lons = pointsOf(grid).map(([, lon]) => lon);
    expect(lons.filter((lon) => lon < -180 || lon > 180)).toEqual([]);
    // A meridian on each edge of the world.
    expect(lons.filter((lon) => Math.abs(lon) === 180)).toHaveLength(2);
  });

  it('is none without a place the lines give the map', () => {
    expect(
      graticuleLines({ map: MAP, transform: { turn: 0, scale: -0, left: 0, top: 0 } }),
    ).toEqual([]);
  });
});
