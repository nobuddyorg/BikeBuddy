'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const blobStorage = require('../lib/blobStorage');
const system = require('../lib/system');
const { toCollectionDetailResponse, toTripDetailResponse } = require('../lib/collectionResponse');
const { readRouteSummaries } = require('../lib/dayRouteStore');
const { ERROR_KEYS } = require('../lib/http');
const { loadOwnedCollection } = require('../lib/ownedCollection');
const { refuseOverRate } = require('../lib/rateLimit');
const { dayRoutesOf } = require('../lib/routeFingerprint');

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

// In the caller's partition only, as above.
async function readOwnTourIds(container, { userId, tourIds }) {
  if (tourIds.length === 0) return [];
  const tours = await db.queryUserItems(container(), {
    userId,
    query: 'SELECT c.id FROM c WHERE c.userId = @userId AND ARRAY_CONTAINS(@tourIds, c.id)',
    parameters: [{ name: '@tourIds', value: tourIds }],
  });
  return tours.map(({ id }) => id);
}

/** A trip with the routes of its days, but for their points: those come with the day looked at. */
async function readTrip({ userId, document }, { collectionRoutesContainer, toursContainer }) {
  const [routes, ownTourIds] = await Promise.all([
    readRouteSummaries(collectionRoutesContainer(), {
      userId,
      collectionId: document.id,
      routeIds: dayRoutesOf(document).map(({ routeId }) => routeId),
    }),
    readOwnTourIds(toursContainer, {
      userId,
      tourIds: document.days.flatMap(({ tourIds = [] }) => tourIds),
    }),
  ]);
  return toTripDetailResponse(document, { routes, ownTourIds });
}

async function getCollection(
  request,
  {
    authenticate = authMiddleware.authenticate,
    collectionsContainer = db.collectionsContainer,
    collectionRoutesContainer = db.collectionRoutesContainer,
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
  if (document.kind === 'trip') {
    const jsonBody = await readTrip(
      { userId, document },
      { collectionRoutesContainer, toursContainer },
    );
    return { status: 200, jsonBody };
  }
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
