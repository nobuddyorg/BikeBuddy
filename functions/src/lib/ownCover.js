// @ts-check
'use strict';

// A picture of the rider's own as the cover of a collection or a trip, which may have no photos yet.
const db = require('./db');
const { coverBlobName, thumbnailBlobName } = require('./blobNames');
const { COLLECTION_SCHEMA_VERSION } = require('./schemaVersion');

// Each 412 means that a save of the open collection landed first.
const MAX_NAMING_ATTEMPTS = 10;

/** @returns {Promise<'named' | 'gone' | 'conflict'>} */
async function tryNaming(container, { current, userId, coverId }) {
  if (!current) return 'gone';
  try {
    await db.patchItem(container, {
      id: current.id,
      partitionKey: userId,
      etag: current._etag,
      operations: [
        { op: 'set', path: '/ownCoverId', value: coverId },
        { op: 'set', path: '/schemaVersion', value: COLLECTION_SCHEMA_VERSION },
      ],
    });
    return 'named';
  } catch (patchError) {
    const { code } = /** @type {{ code?: number }} */ (patchError);
    if (code === 404) return 'gone';
    if (code === 412) return 'conflict';
    throw patchError;
  }
}

/**
 * Says in the stored document which own cover it has, whatever else is saved of it meanwhile. No save of
 * the app sends it, so the revision stays.
 *
 * @param {any} container
 * @param {{ collection: any, userId: string, coverId: string }} naming `coverId` '' for none
 * @returns {Promise<{ isGone: boolean, replacedId: string }>} `replacedId` '' if there was none
 */
async function nameOwnCover(container, { collection, userId, coverId }) {
  const { id } = collection;
  let current = collection;
  for (let attempt = 1; ; attempt++) {
    const outcome = await tryNaming(container, { current, userId, coverId });
    if (outcome !== 'conflict') {
      return { isGone: outcome === 'gone', replacedId: current?.ownCoverId ?? '' };
    }
    if (attempt === MAX_NAMING_ATTEMPTS) {
      throw new Error(`Precondition failed ${MAX_NAMING_ATTEMPTS} times naming the cover of ${id}`);
    }
    current = await db.readItem(container, { id, partitionKey: userId });
  }
}

/**
 * Signed links, named from the caller's id; undefined without an own cover.
 *
 * @param {{ ownCoverId?: string }} document
 * @param {{ userId: string, signUrl: (blobName: string) => Promise<string> }} signing
 */
async function signedOwnCover({ ownCoverId }, { userId, signUrl }) {
  if (!ownCoverId) return undefined;
  const blobName = coverBlobName({ userId, coverId: ownCoverId });
  const [url, thumbUrl] = await Promise.all([
    signUrl(blobName),
    signUrl(thumbnailBlobName(blobName)),
  ]);
  return { id: ownCoverId, url, thumbUrl };
}

module.exports = { nameOwnCover, signedOwnCover };
