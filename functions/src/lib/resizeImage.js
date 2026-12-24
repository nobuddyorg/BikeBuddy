// @ts-check
'use strict';

const { decodeImage } = require('./decodeImage');

const MAX_WIDTH = 2000;
const FULL_QUALITY = 82;

// Sized for the detail panel's photo grid tile at typical device pixel ratios.
const THUMBNAIL_WIDTH = 320;
const THUMBNAIL_QUALITY = 70;

const encodeAs =
  (/** @type {{ width: number, quality: number }} */ { width, quality }) =>
  (/** @type {Buffer} */ buffer, /** @type {number | undefined} */ maxInputPixels = undefined) =>
    decodeImage(buffer, {
      maxInputPixels,
      read: (image) =>
        image.rotate().resize({ width, withoutEnlargement: true }).jpeg({ quality }).toBuffer(),
    });

const resizeImage = encodeAs({ width: MAX_WIDTH, quality: FULL_QUALITY });
const resizeThumbnail = encodeAs({ width: THUMBNAIL_WIDTH, quality: THUMBNAIL_QUALITY });

// Both from the original, so the thumbnail never compounds a second lossy encode.
async function resizeVariants(buffer) {
  const [full, thumbnail] = await Promise.all([resizeImage(buffer), resizeThumbnail(buffer)]);
  return { full, thumbnail };
}

module.exports = { resizeImage, resizeThumbnail, resizeVariants };
