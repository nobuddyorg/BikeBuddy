// @ts-check
'use strict';

const { ERROR_KEYS, unauthorized, error } = require('./http');
const { readItem } = require('./db');
const { invalidIdParams } = require('./validation');
const { isKnownKind } = require('./collection');

/**
 * 401 without a caller, 400 for a malformed id before any read, 404 outside the caller's partition,
 * and for a kind this version does not know, which a save here would destroy.
 *
 * @returns {Promise<{ response: object } | { user: { userId: string }, collection: any }>}
 */
async function loadOwnedCollection(request, { authenticate, collectionsContainer }) {
  const user = await authenticate(request);
  if (!user) return { response: unauthorized() };

  const { collectionId } = request.params;
  const [invalidParam] = invalidIdParams({ collectionId });
  if (invalidParam) return { response: error(400, ERROR_KEYS.invalidId) };

  const collection = await readItem(collectionsContainer(), {
    id: collectionId,
    partitionKey: user.userId,
  });
  if (!collection || !isKnownKind(collection)) {
    return { response: error(404, ERROR_KEYS.collectionNotFound) };
  }

  return { user, collection };
}

module.exports = { loadOwnedCollection };
