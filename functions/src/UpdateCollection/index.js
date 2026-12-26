'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const system = require('../lib/system');
const {
  collectionSaveSchema,
  hasRoomForItems,
  savedCollectionDocument,
} = require('../lib/collection');
const { toSavedCollectionResponse } = require('../lib/collectionResponse');
const { ERROR_KEYS, error } = require('../lib/http');
const { readJsonBody } = require('../lib/jsonBody');
const { loadOwnedCollection } = require('../lib/ownedCollection');
const { refuseOverRate } = require('../lib/rateLimit');

const savedResponse = (document) => ({
  status: 200,
  jsonBody: toSavedCollectionResponse(document),
});

// Sent again because its answer got lost: it is stored already.
const holdsSave = ({ recentSaveIds }, saveId) => recentSaveIds.includes(saveId);

// Another save, this very one sent twice, or a delete can land between the read and this write.
async function replaceCollection(container, { document, partitionKey, etag, saveId }) {
  try {
    await db.replaceItemIfMatch(container, { document, partitionKey, etag });
    return savedResponse(document);
  } catch (replaceError) {
    if (![404, 412].includes(replaceError.code)) throw replaceError;
  }
  const current = await db.readItem(container, { id: document.id, partitionKey });
  if (!current) return error(404, ERROR_KEYS.collectionNotFound);
  return holdsSave(current, saveId)
    ? savedResponse(current)
    : error(409, ERROR_KEYS.collectionChanged);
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
  // A trip saved as a collection, or the reverse, would lose all the other one holds.
  if (!save.success || save.data.collection.kind !== stored.kind) {
    return error(400, ERROR_KEYS.collectionInvalid);
  }
  const { saveId, revision, collection } = save.data;
  if (holdsSave(stored, saveId)) return savedResponse(stored);
  if (revision !== stored.revision) return error(409, ERROR_KEYS.collectionChanged);

  const document = savedCollectionDocument(stored, { collection, saveId, updatedAt: now() });
  // With the planned routes that an app from before them leaves alone; no later save would be taken.
  if (collection.kind === 'collection' && !hasRoomForItems(document)) {
    return error(400, ERROR_KEYS.collectionInvalid);
  }

  return replaceCollection(collectionsContainer(), {
    document,
    partitionKey: user.userId,
    etag: stored._etag,
    saveId,
  });
}

apiRoute('UpdateCollection', {
  methods: ['put'],
  route: 'collections/{collectionId}',
  /* v8 ignore next */
  handler: (request) => updateCollection(request),
});

module.exports = { updateCollection };
