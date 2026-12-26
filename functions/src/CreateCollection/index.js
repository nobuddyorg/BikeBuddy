'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const system = require('../lib/system');
const { readJsonBody } = require('../lib/jsonBody');
const { loadRider } = require('../lib/admittedRider');
const { refuseOverRate } = require('../lib/rateLimit');
const {
  MAX_COLLECTIONS_PER_USER,
  newCollectionSchema,
  newCollectionDocument,
} = require('../lib/collection');
const { toSavedCollectionResponse } = require('../lib/collectionResponse');
const { ERROR_KEYS, error } = require('../lib/http');

// A count is read from the index; for their ids, Cosmos would load a hundred whole trips.
const COUNT_QUERY = 'SELECT VALUE COUNT(1) FROM c WHERE c.userId = @userId';

/**
 * Counted once it is stored: requests at the same moment would each find room before the others
 * store. One too many goes again. Whether it did.
 */
async function isTakenBack(container, { stored, document }) {
  const { id, userId } = document;
  // An earlier request's, which is answered and stays.
  if (stored.createdAt !== document.createdAt) return false;
  const [count] = await db.queryUserItems(container, { userId, query: COUNT_QUERY });
  if (count <= MAX_COLLECTIONS_PER_USER) return false;
  await db.deleteItemIfExists(container, { id, partitionKey: userId });
  return true;
}

// An id counts within the caller's partition only: another rider's of that id is never met.
async function storeNewCollection(container, document) {
  const stored = await db.createItemOrReadExisting(container, {
    document,
    partitionKey: document.userId,
  });
  // Stored by an earlier request and deleted just now: sent again, it must not come back.
  if (!stored) return error(404, ERROR_KEYS.collectionNotFound);
  if (await isTakenBack(container, { stored, document })) {
    return error(409, ERROR_KEYS.collectionLimit);
  }
  return {
    status: 201,
    headers: { Location: `/api/v1/collections/${document.id}` },
    jsonBody: toSavedCollectionResponse(stored),
  };
}

async function createCollection(
  request,
  {
    authenticate = authMiddleware.authenticate,
    deletionsContainer = db.deletionsContainer,
    usersContainer = db.usersContainer,
    toursContainer = db.toursContainer,
    collectionsContainer = db.collectionsContainer,
    rateLimiter = system.collectionSaveRateLimiter,
    now = system.currentTime,
  } = {},
) {
  const guard = await loadRider(request, {
    authenticate,
    deletionsContainer,
    usersContainer,
    toursContainer,
    now,
  });
  if (guard.response) return guard.response;
  const { userId } = guard.user;
  const throttled = refuseOverRate(rateLimiter, {
    userId,
    now: now(),
    errorKey: ERROR_KEYS.collectionRateLimited,
  });
  if (throttled) return throttled;

  const creation = newCollectionSchema.safeParse(await readJsonBody(request));
  if (!creation.success) return error(400, ERROR_KEYS.collectionInvalid);
  const { id: collectionId, ...collection } = creation.data;
  return storeNewCollection(
    collectionsContainer(),
    newCollectionDocument({ collectionId, userId, collection, createdAt: now() }),
  );
}

apiRoute('CreateCollection', {
  methods: ['post'],
  route: 'collections',
  /* v8 ignore next */
  handler: (request) => createCollection(request),
});

module.exports = { createCollection };
