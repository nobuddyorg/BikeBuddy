'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const { loadOwnedCollection } = require('../lib/ownedCollection');

// The document alone: its tours and photos are the rider's own and stay.
async function deleteCollection(
  request,
  {
    authenticate = authMiddleware.authenticate,
    collectionsContainer = db.collectionsContainer,
  } = {},
) {
  const guard = await loadOwnedCollection(request, { authenticate, collectionsContainer });
  if (guard.response) return guard.response;

  await db.deleteItemIfExists(collectionsContainer(), {
    id: guard.collection.id,
    partitionKey: guard.user.userId,
  });
  return { status: 204 };
}

apiRoute('DeleteCollection', {
  methods: ['delete'],
  route: 'collections/{collectionId}',
  /* v8 ignore next */
  handler: (request) => deleteCollection(request),
});

module.exports = { deleteCollection };
