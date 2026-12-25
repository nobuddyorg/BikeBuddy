'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const blobStorage = require('../lib/blobStorage');
const system = require('../lib/system');
const { isKnownKind } = require('../lib/collection');
const { toCollectionSummary } = require('../lib/collectionResponse');
const { unauthorized } = require('../lib/http');

// The list projection: what a collection holds stays out of it, but for the number of its tours.
const LIST_QUERY =
  'SELECT c.id, c.kind, c.name, c.updatedAt, c.cover, ARRAY_LENGTH(c.tourIds) AS tourCount ' +
  'FROM c WHERE c.userId = @userId ORDER BY c.updatedAt DESC';

async function getCollections(
  request,
  {
    authenticate = authMiddleware.authenticate,
    collectionsContainer = db.collectionsContainer,
    imagesContainer = blobStorage.imagesContainer,
    now = system.currentTime,
  } = {},
) {
  const user = await authenticate(request);
  if (!user) return unauthorized();
  const { userId } = user;

  const rows = await db.queryUserItems(collectionsContainer(), { userId, query: LIST_QUERY });
  const signUrl = blobStorage.readUrlSigner({ container: imagesContainer, now: now() });
  const collections = await Promise.all(
    rows.filter(isKnownKind).map((row) => toCollectionSummary(row, { userId, signUrl })),
  );
  return { status: 200, jsonBody: { collections } };
}

apiRoute('GetCollections', {
  methods: ['get'],
  route: 'collections',
  /* v8 ignore next */
  handler: (request) => getCollections(request),
});

module.exports = { getCollections };
