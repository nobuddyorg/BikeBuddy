import { describe, it, expect } from 'vitest';
import { LINE_COLOURS, lineColour } from '../src/lib/lineColours.js';

const OSM_LAND = '#f2efe9';
const OSM_FOREST = '#add19e';

const linearChannels = (hex) =>
  [1, 3, 5]
    .map((start) => parseInt(hex.slice(start, start + 2), 16) / 255)
    .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
const weighted = (weights, channels) =>
  weights.reduce((sum, weight, index) => sum + weight * channels[index], 0);

const luminance = (hex) => weighted([0.2126, 0.7152, 0.0722], linearChannels(hex));
function contrast(one, other) {
  const [darker, lighter] = [luminance(one), luminance(other)].sort((a, b) => a - b);
  return (lighter + 0.05) / (darker + 0.05);
}

// Linear sRGB as seen without the red or the green cones (Machado, Oliveira and Fernandes 2009, severity 1).
const SIGHTS = {
  full: [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
};

// OKLab (Ottosson 2020): equal distances look equally different.
function oklab(channels) {
  const cones = [
    [0.4122214708, 0.5363325363, 0.0514459929],
    [0.2119034982, 0.6806995451, 0.1073969566],
    [0.0883024619, 0.2817188376, 0.6299787005],
  ].map((weights) => Math.cbrt(weighted(weights, channels)));
  return [
    [0.2104542553, 0.793617785, -0.0040720468],
    [1.9779984951, -2.428592205, 0.4505937099],
    [0.0259040371, 0.7827717662, -0.808675766],
  ].map((weights) => weighted(weights, cones));
}

const seen = (hex, sight) =>
  oklab(
    SIGHTS[sight].map((weights) =>
      Math.min(1, Math.max(0, weighted(weights, linearChannels(hex)))),
    ),
  );
function difference({ one, other, sight }) {
  const [first, second] = [seen(one, sight), seen(other, sight)];
  return 100 * Math.hypot(...first.map((value, index) => value - second[index]));
}

// The last one is followed by the first.
const NEIGHBOURS = LINE_COLOURS.map((one, index) => ({
  one,
  other: LINE_COLOURS[(index + 1) % LINE_COLOURS.length],
}));
const smallestDifference = (sight) =>
  Math.min(...NEIGHBOURS.map((pair) => difference({ ...pair, sight })));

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
    expect(smallestDifference('full')).toBeGreaterThanOrEqual(15);
  });

  it.each(['protanopia', 'deuteranopia'])('are told from their neighbours with %s', (sight) => {
    expect(smallestDifference(sight)).toBeGreaterThanOrEqual(8);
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
