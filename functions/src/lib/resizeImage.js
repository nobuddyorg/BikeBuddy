// @ts-check
'use strict';

const { UnreadableImageError, decodeImage } = require('./decodeImage');
const { isJpeg } = require('./fileSignatures');
const { countScans } = require('./jpegScans');
const { createWorkQueue } = require('./workQueue');

const MAX_WIDTH = 2000;
const FULL_QUALITY = 82;

// Sized for the detail panel's photo grid tile at typical device pixel ratios.
const THUMBNAIL_WIDTH = 320;
const THUMBNAIL_QUALITY = 70;

// Encoders write about ten; each goes over the whole picture, so thousands would decode for minutes.
const MAX_JPEG_SCANS = 50;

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
async function renderVariants(/** @type {Buffer} */ buffer) {
  if (isJpeg(buffer) && countScans(buffer) > MAX_JPEG_SCANS) {
    throw new UnreadableImageError(`JPEG has more than ${MAX_JPEG_SCANS} scans`);
  }
  const full = await resizeImage(buffer);
  return { full, thumbnail: await resizeThumbnail(buffer) };
}

// One decode at a time: it can hold the whole picture, about 700 MB of the instance's 2 GB.
const resizeVariants = createWorkQueue({ maxConcurrent: 1, run: renderVariants });

module.exports = { resizeImage, resizeThumbnail, resizeVariants };
