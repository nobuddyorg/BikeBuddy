'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const blobStorage = require('../lib/blobStorage');
const { coverBlobName } = require('../lib/blobNames');
const { ERROR_KEYS, error } = require('../lib/http');
const { loadOwnedCollection } = require('../lib/ownedCollection');
const { nameOwnCover } = require('../lib/ownCover');
const { deleteVariants } = require('../lib/pictureUpload');

// The document first: a failure in between leaves an unreferenced blob, not a cover that is gone.
async function deleteCover(
  request,
  {
    authenticate = authMiddleware.authenticate,
    collectionsContainer = db.collectionsContainer,
    imagesContainer = blobStorage.imagesContainer,
  } = {},
) {
  const guard = await loadOwnedCollection(request, { authenticate, collectionsContainer });
  if (guard.response) return guard.response;
  const { collection } = guard;
  const { userId } = guard.user;

  const named = await nameOwnCover(collectionsContainer(), { collection, userId, coverId: '' });
  if (named.isGone) return error(404, ERROR_KEYS.collectionNotFound);
  if (named.replacedId) {
    const blobName = coverBlobName({ userId, coverId: named.replacedId });
    await deleteVariants(await imagesContainer(), blobName);
  }
  return { status: 204 };
}

apiRoute('DeleteCover', {
  methods: ['delete'],
  route: 'collections/{collectionId}/cover',
  /* v8 ignore next */
  handler: (request) => deleteCover(request),
});

module.exports = { deleteCover };
