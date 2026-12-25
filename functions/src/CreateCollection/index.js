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

const OWN_IDS_QUERY = 'SELECT c.id FROM c WHERE c.userId = @userId';

// Saves at the same moment each count before the others, so a burst can pass the limit by a few.
async function isOverLimit(container, { collectionId, userId }) {
  const stored = await db.queryUserItems(container, { userId, query: OWN_IDS_QUERY });
  return stored.length >= MAX_COLLECTIONS_PER_USER && !stored.some(({ id }) => id === collectionId);
}

// An id counts within the caller's partition only: another rider's of that id is never met.
async function storeNewCollection(container, document) {
  const stored = await db.createItemOrReadExisting(container, {
    document,
    partitionKey: document.userId,
  });
  // Stored by an earlier request and deleted just now: sent again, it must not come back.
  if (!stored) return error(404, ERROR_KEYS.collectionNotFound);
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
  if (await isOverLimit(collectionsContainer(), { collectionId, userId })) {
    return error(409, ERROR_KEYS.collectionLimit);
  }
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
