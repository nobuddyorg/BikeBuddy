'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const blobStorage = require('../lib/blobStorage');
const system = require('../lib/system');
const { isKnownKind } = require('../lib/collection');
const { toCollectionSummary } = require('../lib/collectionResponse');
const { ERROR_KEYS, unauthorized } = require('../lib/http');
const { refuseOverRate } = require('../lib/rateLimit');

// The list projection: of what a collection holds, only which tours, for the app to mark them; of a
// trip, only how many days, and which tours were ridden on them.
const LIST_QUERY =
  'SELECT c.id, c.kind, c.name, c.updatedAt, c.cover, c.tourIds, c.startDate, ' +
  'ARRAY_LENGTH(c.days) AS dayCount, ' +
  'ARRAY(SELECT VALUE t FROM d IN c.days JOIN t IN d.tourIds) AS dayTourIds ' +
  'FROM c WHERE c.userId = @userId ORDER BY c.updatedAt DESC';

async function getCollections(
  request,
  {
    authenticate = authMiddleware.authenticate,
    collectionsContainer = db.collectionsContainer,
    imagesContainer = blobStorage.imagesContainer,
    rateLimiter = system.mapLoadRateLimiter,
    now = system.currentTime,
  } = {},
) {
  const user = await authenticate(request);
  if (!user) return unauthorized();
  const { userId } = user;
  const requestTime = now();
  // Cosmos bills every collection whole for these few fields, all its texts and ids included.
  const throttled = refuseOverRate(rateLimiter, {
    userId,
    now: requestTime,
    errorKey: ERROR_KEYS.collectionRateLimited,
  });
  if (throttled) return throttled;

  const rows = await db.queryUserItems(collectionsContainer(), { userId, query: LIST_QUERY });
  const signUrl = blobStorage.readUrlSigner({ container: imagesContainer, now: requestTime });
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
