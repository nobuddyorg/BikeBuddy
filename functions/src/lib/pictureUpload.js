// @ts-check
'use strict';

const blobStorage = require('./blobStorage');
const { thumbnailBlobName } = require('./blobNames');
const { UnreadableImageError } = require('./decodeImage');
const { isJpegOrPng } = require('./fileSignatures');
const { ERROR_KEYS, error } = require('./http');
const { settleAll, withRollback } = require('./settle');
const { isImageContentType } = require('./validation');

/** @typedef {{ full: Buffer, thumbnail: Buffer }} Variants */

/**
 * @param {any} request
 * @param {(request: any) => Promise<{ mimeType: string, buffer: Buffer }>} parseFile
 * @returns {Promise<{ response: object, buffer?: undefined } | { response?: undefined, buffer: Buffer }>}
 */
async function readPicture(request, parseFile) {
  let file;
  try {
    file = await parseFile(request);
  } catch (parseError) {
    const { status, message } = /** @type {Error & { status?: number }} */ (parseError);
    if (status !== 400) throw parseError;
    return { response: error(400, message) };
  }
  // The declared type and the actual bytes.
  if (!isImageContentType(file.mimeType) || !isJpegOrPng(file.buffer)) {
    return { response: error(400, ERROR_KEYS.imageType) };
  }
  return { buffer: file.buffer };
}

/**
 * What `decode` reads off the picture, or the refusal of one that cannot be read.
 *
 * @template Decoded
 * @param {() => Promise<Decoded>} decode
 * @returns {Promise<{ response: object, decoded?: undefined } | { response?: undefined, decoded: Decoded }>}
 */
async function decodedOrRefused(decode) {
  try {
    return { decoded: await decode() };
  } catch (decodeError) {
    if (!(decodeError instanceof UnreadableImageError)) throw decodeError;
    console.warn(`upload: unreadable photo (${decodeError.message})`);
    return { response: error(400, ERROR_KEYS.imageUnreadable) };
  }
}

/** @param {import('@azure/storage-blob').ContainerClient} container @param {string} blobName */
const deleteVariants = (container, blobName) =>
  settleAll(
    [blobName, thumbnailBlobName(blobName)].map((name) =>
      blobStorage.deleteBlobIfExists(container, name),
    ),
    `Deleting the blobs of ${blobName} failed`,
  );

/**
 * Both uploads settle before a failure is reported, so the rollback races no upload.
 *
 * @param {import('@azure/storage-blob').ContainerClient} container
 * @param {{ blobName: string, variants: Variants, rollback: () => Promise<unknown> }} picture
 */
async function storeVariants(container, { blobName, variants, rollback }) {
  const upload = (/** @type {string} */ name, /** @type {Buffer} */ data) =>
    blobStorage.uploadBlob(container, {
      blobName: name,
      data,
      contentType: 'image/jpeg',
      cacheControl: blobStorage.IMMUTABLE_CACHE_CONTROL,
    });
  await withRollback(
    () =>
      settleAll(
        [upload(blobName, variants.full), upload(thumbnailBlobName(blobName), variants.thumbnail)],
        `Uploading the blobs of ${blobName} failed`,
      ),
    rollback,
  );
}

module.exports = { readPicture, decodedOrRefused, deleteVariants, storeVariants };
