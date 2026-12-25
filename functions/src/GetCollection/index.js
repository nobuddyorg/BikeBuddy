'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const blobStorage = require('../lib/blobStorage');
const system = require('../lib/system');
const { toCollectionDetailResponse } = require('../lib/collectionResponse');
const { ERROR_KEYS } = require('../lib/http');
const { loadOwnedCollection } = require('../lib/ownedCollection');
const { refuseOverRate } = require('../lib/rateLimit');

// Without heatmapData, which tours from before #615 still hold: the page has the tracks already.
const TOURS_QUERY =
  'SELECT c.id, c.name, c.createdAt, c.distance, c.elevationGain, c.maxElevation, ' +
  'c.durationSeconds, c.movingSeconds, c.images ' +
  'FROM c WHERE c.userId = @userId AND ARRAY_CONTAINS(@tourIds, c.id)';

// In the caller's partition only: a deleted tour's id, or another rider's, finds nothing there.
async function readTours(container, { userId, tourIds }) {
  const tours = await db.queryUserItems(container, {
    userId,
    query: TOURS_QUERY,
    parameters: [{ name: '@tourIds', value: tourIds }],
  });
  return tourIds.flatMap((tourId) => tours.filter(({ id }) => id === tourId));
}

async function getCollection(
  request,
  {
    authenticate = authMiddleware.authenticate,
    collectionsContainer = db.collectionsContainer,
    toursContainer = db.toursContainer,
    imagesContainer = blobStorage.imagesContainer,
    rateLimiter = system.mapLoadRateLimiter,
    now = system.currentTime,
  } = {},
) {
  const guard = await loadOwnedCollection(request, { authenticate, collectionsContainer });
  if (guard.response) return guard.response;
  const { userId } = guard.user;
  const requestTime = now();
  const throttled = refuseOverRate(rateLimiter, {
    userId,
    now: requestTime,
    errorKey: ERROR_KEYS.collectionRateLimited,
  });
  if (throttled) return throttled;

  const { collection: document } = guard;
  const tours = await readTours(toursContainer(), { userId, tourIds: document.tourIds });
  const signUrl = blobStorage.readUrlSigner({ container: imagesContainer, now: requestTime });
  return {
    status: 200,
    jsonBody: await toCollectionDetailResponse({ document, tours }, { userId, signUrl }),
  };
}

apiRoute('GetCollection', {
  methods: ['get'],
  route: 'collections/{collectionId}',
  /* v8 ignore next */
  handler: (request) => getCollection(request),
});

module.exports = { getCollection };
