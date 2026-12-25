// How colours are seen, for the tests of the palettes.

const linearChannels = (hex) =>
  [1, 3, 5]
    .map((start) => parseInt(hex.slice(start, start + 2), 16) / 255)
    .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
const weighted = (weights, channels) =>
  weights.reduce((sum, weight, index) => sum + weight * channels[index], 0);

const luminance = (hex) => weighted([0.2126, 0.7152, 0.0722], linearChannels(hex));
export function contrast(one, other) {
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
export function difference({ one, other, sight }) {
  const [first, second] = [seen(one, sight), seen(other, sight)];
  return 100 * Math.hypot(...first.map((value, index) => value - second[index]));
}

/** The two neighbours most alike, where the last one is followed by the first. */
export const smallestDifference = (colours, sight) =>
  Math.min(
    ...colours.map((one, index) =>
      difference({ one, other: colours[(index + 1) % colours.length], sight }),
    ),
  );
