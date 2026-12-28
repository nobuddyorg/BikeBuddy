'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const blobStorage = require('../lib/blobStorage');
const { coverBlobName } = require('../lib/blobNames');
const { deleteRoutesOfTrip } = require('../lib/dayRouteStore');
const { loadOwnedCollection } = require('../lib/ownedCollection');
const { deleteVariants } = require('../lib/pictureUpload');

// The document first, then its own cover and the routes of its days: whatever a failure leaves of these
// nobody names, so the next sweep takes it (lib/dayRouteStore.js). Tours and their photos stay.
async function deleteCollection(
  request,
  {
    authenticate = authMiddleware.authenticate,
    collectionsContainer = db.collectionsContainer,
    collectionRoutesContainer = db.collectionRoutesContainer,
    imagesContainer = blobStorage.imagesContainer,
  } = {},
) {
  const guard = await loadOwnedCollection(request, { authenticate, collectionsContainer });
  if (guard.response) return guard.response;
  const { user, collection } = guard;
  const { userId } = user;

  await db.deleteItemIfExists(collectionsContainer(), { id: collection.id, partitionKey: userId });
  if (collection.ownCoverId) {
    const blobName = coverBlobName({ userId, coverId: collection.ownCoverId });
    await deleteVariants(await imagesContainer(), blobName);
  }
  if (collection.kind === 'trip') {
    await deleteRoutesOfTrip(collectionRoutesContainer(), { userId, collectionId: collection.id });
  }
  return { status: 204 };
}

apiRoute('DeleteCollection', {
  methods: ['delete'],
  route: 'collections/{collectionId}',
  /* v8 ignore next */
  handler: (request) => deleteCollection(request),
});

module.exports = { deleteCollection };
