'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const blobStorage = require('../lib/blobStorage');
const system = require('../lib/system');
const { gpxBlobName, imageBlobName } = require('../lib/blobNames');
const { compressedResponse } = require('../lib/compression');
const { toExportDocument, toExportProfile, toExportTour } = require('../lib/exportDocument');
const { gpxDownloadDisposition } = require('../lib/tourResponse');
const { ERROR_KEYS, unauthorized } = require('../lib/http');
const { signedOwnCover } = require('../lib/ownCover');
const { refuseOverRate, tooManyRequests } = require('../lib/rateLimit');
const { exportPlace } = require('../lib/serviceLimits');
const { readTracksByTour } = require('../lib/tourTrack');

const RETRY_AFTER_RUNNING_EXPORT_SECONDS = 30;
const ALL_OWN_DOCUMENTS_QUERY = 'SELECT * FROM c WHERE c.userId = @userId';

// Blob names from the token's user id, never a stored one; tours seeded without an upload have no GPX.
async function withSignedLinks(tour, { userId, signGpx, signImage }) {
  const tourId = tour.id;
  const [gpxFileUrl, imageUrls] = await Promise.all([
    tour.gpxFileUrl
      ? signGpx(gpxBlobName({ userId, tourId }), {
          contentDisposition: gpxDownloadDisposition(tour.name),
        })
      : undefined,
    Promise.all(
      (tour.images ?? []).map((image) =>
        signImage(imageBlobName({ userId, tourId, imageId: image.id })),
      ),
    ),
  ]);
  return toExportTour(tour, { gpxFileUrl, imageUrls });
}

async function withCoverLink(collection, { userId, signImage }) {
  const cover = await signedOwnCover(collection, { userId, signUrl: signImage });
  return { ...toExportDocument(collection), ...(cover && { ownCoverUrl: cover.url }) };
}

async function wholeAccount({
  userId,
  requestTime,
  usersContainer,
  toursContainer,
  tracksContainer,
  plansContainer,
  collectionsContainer,
  collectionRoutesContainer,
  gpxContainer,
  imagesContainer,
}) {
  const [profile, place, storedTours, tracksByTour, plans, collections, collectionRoutes] =
    await Promise.all([
      db.readItem(usersContainer(), { id: userId, partitionKey: userId }),
      exportPlace({ userId, usersContainer }),
      db.queryUserItems(toursContainer(), { userId, query: ALL_OWN_DOCUMENTS_QUERY }),
      readTracksByTour({ userId, toursContainer, tracksContainer }),
      db.queryUserItems(plansContainer(), { userId, query: ALL_OWN_DOCUMENTS_QUERY }),
      db.queryUserItems(collectionsContainer(), { userId, query: ALL_OWN_DOCUMENTS_QUERY }),
      db.queryUserItems(collectionRoutesContainer(), { userId, query: ALL_OWN_DOCUMENTS_QUERY }),
    ]);
  // The export keeps one document per tour: its track goes back in, wherever it is stored.
  const tours = storedTours.map((tour) => ({
    ...tour,
    ...(tracksByTour.get(tour.id) ?? { heatmapData: [], segmentStarts: [] }),
  }));
  const signers = {
    userId,
    signGpx: blobStorage.readUrlSigner({ container: gpxContainer, now: requestTime }),
    signImage: blobStorage.readUrlSigner({ container: imagesContainer, now: requestTime }),
  };

  return {
    status: 200,
    headers: { 'Content-Disposition': 'attachment; filename="bikebuddy-export.json"' },
    jsonBody: {
      exportedAt: requestTime.toISOString(),
      linksExpireAt: blobStorage.sasExpiresOn(requestTime).toISOString(),
      user: profile ? toExportProfile(profile) : null,
      place,
      tours: await Promise.all(tours.map((tour) => withSignedLinks(tour, signers))),
      plans: plans.map(toExportDocument),
      collections: await Promise.all(
        collections.map((collection) => withCoverLink(collection, signers)),
      ),
      collectionRoutes: collectionRoutes.map(toExportDocument),
    },
  };
}

// GDPR data portability: every document of the caller, with short-lived links to their files.
async function exportData(
  request,
  {
    authenticate = authMiddleware.authenticate,
    rateLimiter = system.exportRateLimiter,
    exportSlots = system.exportSlots,
    usersContainer = db.usersContainer,
    toursContainer = db.toursContainer,
    tracksContainer = db.tracksContainer,
    plansContainer = db.plansContainer,
    collectionsContainer = db.collectionsContainer,
    collectionRoutesContainer = db.collectionRoutesContainer,
    gpxContainer = blobStorage.gpxContainer,
    imagesContainer = blobStorage.imagesContainer,
    now = system.currentTime,
  } = {},
) {
  const user = await authenticate(request);
  if (!user) return unauthorized();
  const { userId } = user;
  const requestTime = now();
  const errorKey = ERROR_KEYS.exportRateLimited;
  return exportSlots.run(userId, {
    refusal: tooManyRequests(errorKey, RETRY_AFTER_RUNNING_EXPORT_SECONDS),
    work: async () => {
      const refusal = refuseOverRate(rateLimiter, { userId, now: requestTime, errorKey });
      if (refusal) return refusal;
      const account = await wholeAccount({
        userId,
        requestTime,
        usersContainer,
        toursContainer,
        tracksContainer,
        plansContainer,
        collectionsContainer,
        collectionRoutesContainer,
        gpxContainer,
        imagesContainer,
      });
      // Not left to apiRoute: the body needs the memory this slot stands for.
      return compressedResponse(account, request.headers.get('accept-encoding'));
    },
  });
}

apiRoute('ExportData', {
  methods: ['get'],
  route: 'me/export',
  /* v8 ignore next */
  handler: (request) => exportData(request),
});

module.exports = { exportData };
