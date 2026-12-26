// @ts-check

// What the pixels of a rain picture mean. The layers have different colours, and grey is light rain in
// the forecast but "no data" in the radar: here all of them become the same few steps.

import { pixelAt } from './rainSection.js';

/** @typedef {import('./rainPictures.js').Scale} Scale */
/** @typedef {import('./rainPictures.js').PictureAt} PictureAt */
/** @typedef {import('./rainSection.js').Section} Section */
/** @typedef {[number, number, number]} Rgb */

const DRY = 0;
const LIGHT = 1;
const MODERATE = 2;
const HEAVY = 3;
const NO_DATA = 4;

/** The legend of the forecast's layers, in mm: from 0.1, 2, 5, 10, 15, 20, 25, 30, 40, 60, 80, 100, 130 and 160. @type {Rgb[]} */
const FORECAST_COLOURS = [
  [192, 192, 192],
  [254, 254, 192],
  [254, 254, 91],
  [207, 242, 0],
  [160, 214, 37],
  [54, 201, 105],
  [0, 215, 215],
  [0, 166, 221],
  [0, 0, 254],
  [151, 48, 194],
  [217, 38, 199],
  [254, 0, 0],
  [160, 0, 0],
  [96, 96, 96],
];

/** The legend of the radar, in mm an hour: from 0.1, 0.2, 0.4, 1, 2, 3, 5, 7.5, 10, 15, 30, 45, 75, 100 and 150. @type {Rgb[]} */
const RADAR_COLOURS = [
  [51, 255, 255],
  [26, 204, 154],
  [1, 153, 52],
  [77, 179, 27],
  [153, 204, 1],
  [204, 230, 1],
  [255, 255, 1],
  [255, 196, 1],
  [255, 137, 1],
  [255, 69, 1],
  [254, 0, 0],
  [229, 0, 76],
  [204, 0, 152],
  [102, 0, 203],
  [0, 0, 254],
];

/** Moderate is from about 2 mm an hour, heavy from about 5: at which place of the legend that is. @type {Record<Scale, { colours: Rgb[], moderateFrom: number, heavyFrom: number }>} */
const SCALES = {
  hour: { colours: FORECAST_COLOURS, moderateFrom: 1, heavyFrom: 2 },
  threeHours: { colours: FORECAST_COLOURS, moderateFrom: 2, heavyFrom: 4 },
  radar: { colours: RADAR_COLOURS, moderateFrom: 4, heavyFrom: 6 },
};

/** Browsers that guard against being recognised change the colours they let a page read, a little. */
const SAME_COLOUR = 12;
const CLEAR_ALPHA = 2;
const OPAQUE_ALPHA = 247;
const CHANNELS = 4;

/** The four bytes of a pixel as one number, as `wordsOf` reads them. @param {number[]} channels */
const wordOf = (channels) => new Uint32Array(Uint8Array.from(channels).buffer)[0];

/** A pixel at a time instead of its channels. @param {Uint8ClampedArray} pixels */
const wordsOf = ({ buffer, byteOffset, length }) =>
  new Uint32Array(buffer, byteOffset, length / CHANNELS);

/** By level: blue, the more rain the darker, and a trace of grey where nothing is known. */
const PAINT = [
  0,
  wordOf([56, 139, 253, 150]),
  wordOf([29, 78, 216, 185]),
  wordOf([76, 29, 149, 215]),
  wordOf([100, 116, 139, 70]),
];

/** @param {Scale} scale @param {Uint8ClampedArray} pixel red, green, blue and alpha */
function levelOf(scale, [red, green, blue, alpha]) {
  if (alpha < CLEAR_ALPHA) return DRY;
  if (alpha < OPAQUE_ALPHA) return NO_DATA;
  const { colours, moderateFrom, heavyFrom } = SCALES[scale];
  const place = colours.findIndex(
    (colour) => Math.hypot(red - colour[0], green - colour[1], blue - colour[2]) <= SAME_COLOUR,
  );
  // The edge of the radar, or a colour the legend does not have.
  if (place === -1) return NO_DATA;
  if (place >= heavyFrom) return HEAVY;
  return place >= moderateFrom ? MODERATE : LIGHT;
}

/**
 * How much it rains at each pixel, in a byte. A colour covers large patches of a picture, so whole
 * runs of the same pixels are read at once.
 *
 * @param {Uint8ClampedArray} pixels as a canvas answers them
 * @param {Scale} scale
 */
export function readLevels(pixels, scale) {
  const words = wordsOf(pixels);
  const levels = new Uint8Array(words.length);
  let end = 0;
  while (end < words.length) {
    const start = end;
    while (words[end] === words[start]) end++;
    const at = start * CHANNELS;
    levels.fill(levelOf(scale, pixels.subarray(at, at + CHANNELS)), start, end);
  }
  return levels;
}

/** Paints them in the app's own colours. @param {Uint8Array} levels @param {Uint8ClampedArray} pixels of a canvas of the same size */
export function paintLevels(levels, pixels) {
  const words = wordsOf(pixels);
  levels.forEach((level, index) => {
    words[index] = PAINT[level];
  });
}

/**
 * Rain by place and minute out of the pictures: `rainFromHours` answers the same out of the forecast.
 *
 * @param {{ section: Section, pictureAt: PictureAt, levels: Map<string, Uint8Array> }} loaded `levels` by
 *   the id of the picture; may still grow
 * @returns {import('./weatherHours.js').RainAt}
 */
export const rainFromPictures =
  ({ section, pictureAt, levels }) =>
  (place, minute) => {
    const picture = pictureAt(minute);
    const seen = picture && levels.get(picture.id)?.[pixelAt(section, place)];
    const level = seen ?? NO_DATA;
    return level === NO_DATA ? 'unknown' : level !== DRY;
  };
