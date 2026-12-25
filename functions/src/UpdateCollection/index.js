'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const system = require('../lib/system');
const { collectionSaveSchema, savedCollectionDocument } = require('../lib/collection');
const { toSavedCollectionResponse } = require('../lib/collectionResponse');
const { ERROR_KEYS, error } = require('../lib/http');
const { readJsonBody } = require('../lib/jsonBody');
const { loadOwnedCollection } = require('../lib/ownedCollection');
const { refuseOverRate } = require('../lib/rateLimit');

const savedResponse = (document) => ({
  status: 200,
  jsonBody: toSavedCollectionResponse(document),
});

// Another save or a delete can land between the read and this write.
async function replaceCollection(container, { document, partitionKey, etag }) {
  try {
    await db.replaceItemIfMatch(container, { document, partitionKey, etag });
  } catch (replaceError) {
    if (replaceError.code === 412) return error(409, ERROR_KEYS.collectionChanged);
    if (replaceError.code === 404) return error(404, ERROR_KEYS.collectionNotFound);
    throw replaceError;
  }
  return savedResponse(document);
}

async function updateCollection(
  request,
  {
    authenticate = authMiddleware.authenticate,
    collectionsContainer = db.collectionsContainer,
    rateLimiter = system.collectionSaveRateLimiter,
    now = system.currentTime,
  } = {},
) {
  const guard = await loadOwnedCollection(request, { authenticate, collectionsContainer });
  if (guard.response) return guard.response;
  const { collection: stored, user } = guard;
  const throttled = refuseOverRate(rateLimiter, {
    userId: user.userId,
    now: now(),
    errorKey: ERROR_KEYS.collectionRateLimited,
  });
  if (throttled) return throttled;

  const save = collectionSaveSchema.safeParse(await readJsonBody(request));
  if (!save.success) return error(400, ERROR_KEYS.collectionInvalid);
  const { saveId, revision, collection } = save.data;
  // Sent again because its answer got lost: it is stored already.
  if (stored.recentSaveIds.includes(saveId)) return savedResponse(stored);
  if (revision !== stored.revision) return error(409, ERROR_KEYS.collectionChanged);

  return replaceCollection(collectionsContainer(), {
    document: savedCollectionDocument(stored, { collection, saveId, updatedAt: now() }),
    partitionKey: user.userId,
    etag: stored._etag,
  });
}

apiRoute('UpdateCollection', {
  methods: ['put'],
  route: 'collections/{collectionId}',
  /* v8 ignore next */
  handler: (request) => updateCollection(request),
});

module.exports = { updateCollection };
