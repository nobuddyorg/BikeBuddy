// @ts-check
'use strict';

const { decodeImage } = require('./decodeImage');

// One size for every photo, or a larger one would count as less sharp; small also keeps it cheap.
const GREY_COPY_BOX = { width: 256, height: 256 };

/**
 * The variance of a Laplacian over every pixel that has four neighbours: high where the picture
 * has fine detail, near 0 where it is blurred, and 0 where no pixel has four neighbours.
 *
 * @param {{ data: Uint8Array, info: { width: number, height: number } }} grey
 */
function sharpnessOf({ data, info: { width, height } }) {
  let count = 0;
  let mean = 0;
  let squares = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const at = y * width + x;
      const edge = data[at - width] + data[at - 1] + data[at + 1] + data[at + width] - 4 * data[at];
      // Welford's running variance: one pass, and no list of 65,000 values per upload.
      const fromMean = edge - mean;
      count += 1;
      mean += fromMean / count;
      squares += fromMean * (edge - mean);
    }
  }
  return count === 0 ? 0 : Math.round((squares / count) * 10) / 10;
}

const LOOK_ROWS = 8;
const LOOK_COLUMNS = 9;

/**
 * A 64-bit difference hash: one bit per neighbouring pair in a row, set where it gets brighter.
 *
 * @param {Uint8Array} brightness LOOK_ROWS rows of LOOK_COLUMNS grey values
 * @returns {string} 16 hex characters; near-identical pictures differ in few bits
 */
function lookOf(brightness) {
  let bits = '';
  for (let at = 0; at < LOOK_ROWS * LOOK_COLUMNS; at++) {
    if ((at + 1) % LOOK_COLUMNS === 0) continue;
    bits += brightness[at + 1] > brightness[at] ? '1' : '0';
  }
  return BigInt(`0b${bits}`)
    .toString(16)
    .padStart(bits.length / 4, '0');
}

/** @param {import('sharp').Sharp} image */
async function measure(image) {
  const { width, height } = await image.metadata();
  const grey = await image
    .greyscale()
    .resize({ ...GREY_COPY_BOX, fit: 'inside', withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width, height, grey };
}

/** @param {{ data: Buffer, info: import('sharp').CreateRaw }} grey */
const shrinkForLook = ({ data, info }) =>
  decodeImage(data, {
    raw: info,
    read: (image) =>
      image
        .resize({ width: LOOK_COLUMNS, height: LOOK_ROWS, fit: 'fill' })
        .greyscale()
        .raw()
        .toBuffer(),
  });

/**
 * What a photo's entry says about its picture, read from the stored full size: the upload and
 * scripts/backfillImageFacts.js measure the same file, so their values compare.
 *
 * @param {Buffer} picture
 */
async function imageFacts(picture) {
  const { width, height, grey } = await decodeImage(picture, { read: measure });
  return {
    width,
    height,
    sharpness: sharpnessOf(grey),
    look: lookOf(await shrinkForLook(grey)),
  };
}

module.exports = { sharpnessOf, lookOf, imageFacts };
