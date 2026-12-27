// @ts-check
'use strict';

// Required on first call: the worker loads every function, and sharp was 42 of its 434 ms of require (#578).
/** @type {(...args: Parameters<typeof import('sharp')>) => import('sharp').Sharp} */
const sharp = (...args) => {
  const openImage = require('sharp');
  // Every upload is another photo, so kept pixels would only cost memory.
  openImage.cache(false);
  return openImage(...args);
};

// Bounds the decode memory of a crafted upload, far below sharp's ~268 megapixel default.
const MAX_INPUT_PIXELS = 100_000_000;

/** The uploaded photo itself is damaged or too large, so sending it again changes nothing. */
class UnreadableImageError extends Error {
  /** @param {string} message @param {ErrorOptions} [options] */
  constructor(message, options) {
    super(message, options);
    this.name = 'UnreadableImageError';
  }
}

/**
 * Answers with what `read` gets out of the image; `raw` describes a buffer of bare pixels.
 *
 * @template Answer
 * @param {Buffer} buffer
 * @param {{ read: (image: import('sharp').Sharp) => Promise<Answer>, maxInputPixels?: number, raw?: import('sharp').CreateRaw }} options
 * @returns {Promise<Answer>}
 */
async function decodeImage(buffer, { read, maxInputPixels = MAX_INPUT_PIXELS, raw }) {
  const image = sharp(buffer, { limitInputPixels: maxInputPixels, raw });
  try {
    return await read(image);
  } catch (error) {
    const { message } = /** @type {Error} */ (error);
    // sharp has no error codes: only the text tells a full server from a bad photo.
    if (/memory|creating thread/i.test(message)) throw error;
    throw new UnreadableImageError(message, { cause: error });
  }
}

module.exports = { UnreadableImageError, decodeImage };
