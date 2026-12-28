'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const blobStorage = require('../lib/blobStorage');
const system = require('../lib/system');
const { coverBlobName } = require('../lib/blobNames');
const { ERROR_KEYS, error } = require('../lib/http');
const { loadOwnedCollection } = require('../lib/ownedCollection');
const { nameOwnCover, signedOwnCover } = require('../lib/ownCover');
const { parseMultipart } = require('../lib/parseMultipart');
const {
  readPicture,
  decodedOrRefused,
  deleteVariants,
  storeVariants,
} = require('../lib/pictureUpload');
const { refuseOverRate } = require('../lib/rateLimit');
const { resizeVariants } = require('../lib/resizeImage');
const { refuseUpload } = require('../lib/riderAllowance');
const { withRollback } = require('../lib/settle');

/** Stores the picture, then names it in the document, and only then drops the one it replaces. */
async function replaceCover({ collection, userId, variants, coverId }, stores) {
  const container = await stores.imagesContainer();
  const collections = stores.collectionsContainer();
  const blobName = coverBlobName({ userId, coverId });
  const rollback = async () => {
    // Not the blobs of one that is named, though the answer to that got lost.
    const current = await db.readItem(collections, { id: collection.id, partitionKey: userId });
    if (current?.ownCoverId !== coverId) await deleteVariants(container, blobName);
  };
  await storeVariants(container, { blobName, variants, rollback });
  const named = await withRollback(
    () => nameOwnCover(collections, { collection, userId, coverId }),
    rollback,
  );
  if (named.isGone) {
    await rollback();
    return { response: error(404, ERROR_KEYS.collectionNotFound) };
  }
  if (named.replacedId) {
    await deleteVariants(container, coverBlobName({ userId, coverId: named.replacedId }));
  }
  return {};
}

async function uploadCover(
  request,
  {
    authenticate = authMiddleware.authenticate,
    usersContainer = db.usersContainer,
    toursContainer = db.toursContainer,
    collectionsContainer = db.collectionsContainer,
    imagesContainer = blobStorage.imagesContainer,
    parseFile = parseMultipart,
    resize = resizeVariants,
    rateLimiter = system.uploadRateLimiter,
    byteLimiters = system.uploadByteLimiters,
    newId = system.newId,
    now = system.currentTime,
  } = {},
) {
  const guard = await loadOwnedCollection(request, { authenticate, collectionsContainer });
  if (guard.response) return guard.response;
  const { collection } = guard;
  const { userId } = guard.user;
  const throttled = refuseOverRate(rateLimiter, { userId, now: now() });
  if (throttled) return throttled;

  const picture = await readPicture(request, parseFile);
  if (picture.response) return picture.response;
  const resized = await decodedOrRefused(() => resize(picture.buffer));
  if (resized.response) return resized.response;
  const { decoded: variants } = resized;
  const overAllowance = await refuseUpload({
    userId,
    profile: await db.readItem(usersContainer(), { id: userId, partitionKey: userId }),
    adding: { tours: 0, bytes: variants.full.length + variants.thumbnail.length },
    usersContainer,
    toursContainer,
    byteLimiters,
    now,
  });
  if (overAllowance) return overAllowance;

  const coverId = newId();
  const replaced = await replaceCover(
    { collection, userId, variants, coverId },
    { imagesContainer, collectionsContainer },
  );
  if (replaced.response) return replaced.response;
  const signUrl = blobStorage.readUrlSigner({ container: imagesContainer, now: now() });
  return {
    status: 201,
    jsonBody: { ownCover: await signedOwnCover({ ownCoverId: coverId }, { userId, signUrl }) },
  };
}

apiRoute('UploadCover', {
  methods: ['post'],
  route: 'collections/{collectionId}/cover',
  /* v8 ignore next */
  handler: (request) => uploadCover(request),
});

module.exports = { uploadCover };
