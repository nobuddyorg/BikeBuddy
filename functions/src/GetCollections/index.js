'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const blobStorage = require('../lib/blobStorage');
const system = require('../lib/system');
const { isKnownKind } = require('../lib/collection');
const { toCollectionSummary } = require('../lib/collectionResponse');
const { readTripDistances } = require('../lib/dayRouteStore');
const { ERROR_KEYS, unauthorized } = require('../lib/http');
const { refuseOverRate } = require('../lib/rateLimit');

// The list projection: of what a collection holds, only which tours and plans, for the app to mark
// them; of a trip, what tells its days and their routes (lib/routeFingerprint.js).
const LIST_QUERY =
  'SELECT c.id, c.kind, c.name, c.updatedAt, c.cover, c.highlights, c.dismissedImages, c.tourIds, ' +
  'c.planIds, c.rule, c.startDate, c.start, c.defaults, c.days, c.stays ' +
  'FROM c WHERE c.userId = @userId ORDER BY c.updatedAt DESC';

// Of each photo only what lib/highlights.js judges it by.
const PHOTOS_QUERY =
  'SELECT c.id, ARRAY(SELECT i.id, i.width, i.height, i.sharpness, i.look, i.lat, i.lon, i.takenAt ' +
  'FROM i IN c.images) AS images ' +
  'FROM c WHERE c.userId = @userId AND ARRAY_CONTAINS(@tourIds, c.id) AND ARRAY_LENGTH(c.images) > 0';
// Rows this narrow fit one round trip.
const PHOTO_ROWS_PER_REQUEST = 1000;

/** The rides with photos among which the covers of all collections are found, in one query. */
async function readToursForCovers(container, { userId, rows }) {
  const collections = rows.filter(({ kind }) => kind === 'collection');
  const tourIds = [...new Set(collections.flatMap((row) => row.tourIds))];
  if (tourIds.length === 0) return new Map();
  const tours = await db.queryUserItems(container(), {
    userId,
    query: PHOTOS_QUERY,
    parameters: [{ name: '@tourIds', value: tourIds }],
    maxItemCount: PHOTO_ROWS_PER_REQUEST,
  });
  return new Map(tours.map((tour) => [tour.id, tour]));
}

async function getCollections(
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

  const stored = await db.queryUserItems(collectionsContainer(), { userId, query: LIST_QUERY });
  const rows = stored.filter(isKnownKind);
  const [distances, toursById] = await Promise.all([
    readTripDistances(collectionRoutesContainer, {
      userId,
      trips: rows.filter(({ kind }) => kind === 'trip'),
    }),
    readToursForCovers(toursContainer, { userId, rows }),
  ]);
  const signUrl = blobStorage.readUrlSigner({ container: imagesContainer, now: requestTime });
  const collections = await Promise.all(
    rows.map((row) =>
      toCollectionSummary(row, { userId, signUrl, toursById, distanceKm: distances.get(row.id) }),
    ),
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
