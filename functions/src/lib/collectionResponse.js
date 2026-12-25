// @ts-check
'use strict';

const { imageBlobName, thumbnailBlobName } = require('./blobNames');
const { suggestHighlights, coverOf } = require('./highlights');
const { isGeotagged, toSignedImage } = require('./tourImages');
const { tourName } = require('./tourResponse');

/**
 * `signUrl` signs a blob name, always built from the caller's own `userId`, never a stored name.
 *
 * @typedef {{ userId: string, signUrl: (blobName: string) => Promise<string> }} Signing
 * @typedef {import('./highlights').PictureReference} PictureReference
 */

/** What creating and saving answer: the version the next save names. */
const toSavedCollectionResponse = ({ id, revision, updatedAt }) => ({ id, revision, updatedAt });

/**
 * A row of the list. The cover is not looked up, so the link of a deleted photo reads nothing.
 *
 * @param {{ id: string, kind: string, name: string, tourIds: string[], updatedAt: string,
 *   cover?: PictureReference }} row
 * @param {Signing} signing
 */
async function toCollectionSummary({ id, kind, name, tourIds, updatedAt, cover }, signing) {
  const summary = { id, kind, name, tourCount: tourIds.length, tourIds, updatedAt };
  if (!cover) return summary;
  const blobName = imageBlobName({ ...cover, userId: signing.userId });
  return { ...summary, coverUrl: await signing.signUrl(thumbnailBlobName(blobName)) };
}

const toCollectionImage = (image) => ({
  id: image.id,
  ...(isGeotagged(image) && { lat: image.lat, lon: image.lon }),
  ...(image.takenAt && { takenAt: image.takenAt }),
  ...(image.width && { width: image.width, height: image.height }),
});

const toCollectionTour = (tour) => ({
  id: tour.id,
  name: tourName(tour.name),
  createdAt: tour.createdAt,
  distance: tour.distance,
  elevationGain: tour.elevationGain ?? null,
  maxElevation: tour.maxElevation ?? null,
  durationSeconds: tour.durationSeconds ?? null,
  movingSeconds: tour.movingSeconds ?? null,
  images: (tour.images ?? []).map(toCollectionImage),
});

// Without what names a tour or photo that is gone, so the next save forgets it.
function toCollectionResponse(document, tours) {
  const tourIds = tours.map(({ id }) => id);
  const exists = ({ tourId, imageId }) =>
    tours.find(({ id }) => id === tourId)?.images?.some(({ id }) => id === imageId);
  return {
    id: document.id,
    kind: document.kind,
    name: document.name,
    description: document.description,
    order: document.order,
    tourIds,
    highlights: document.highlights.filter(exists),
    dismissedImages: document.dismissedImages,
    ...(document.cover && exists(document.cover) && { cover: document.cover }),
    texts: document.texts.filter(({ tourId }) => tourIds.includes(tourId)),
    revision: document.revision,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  };
}

/**
 * @param {{ document: any, tours: any[] }} stored the tours in the collection's own order
 * @param {Signing} signing
 */
async function toCollectionDetailResponse({ document, tours }, { userId, signUrl }) {
  const collection = toCollectionResponse(document, tours);
  const { highlights: chosen, dismissedImages: dismissed } = collection;
  const suggested = suggestHighlights({ tours, chosen, dismissed });
  const cover = coverOf({
    tours,
    cover: collection.cover,
    highlights: [...chosen, ...suggested],
  });
  const sign = async ({ tourId, imageId }) => {
    const { url, thumbUrl } = await toSignedImage({ id: imageId }, { userId, tourId, signUrl });
    return { tourId, imageId, url, thumbUrl };
  };
  return {
    collection,
    tours: tours.map(toCollectionTour),
    highlights: {
      chosen: await Promise.all(chosen.map(sign)),
      suggested: await Promise.all(suggested.map(sign)),
      ...(cover && { cover: await sign(cover) }),
    },
  };
}

module.exports = {
  toSavedCollectionResponse,
  toCollectionSummary,
  toCollectionDetailResponse,
};
