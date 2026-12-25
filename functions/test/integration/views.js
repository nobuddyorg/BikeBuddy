'use strict';

// Reading back what a request may have changed, and where a signed URL points.

const CONTAINERS = new Set(['gpx-files', 'tour-images']);

// Azurite serves path-style URLs: /<account>/<container>/<blob name>.
function blobNameOf(url) {
  const segments = new URL(url).pathname.split('/').map(decodeURIComponent);
  const container = segments.findIndex((segment) => CONTAINERS.has(segment));
  return segments.slice(container + 1).join('/');
}

const imageUrlsOf = (images) => images.flatMap((image) => [image.url, image.thumbUrl]);

/** Every signed URL in a tour detail: its GPX file, each photo and thumbnail. */
const signedUrlsOf = (detail) => [
  ...(detail.gpxFileUrl ? [detail.gpxFileUrl] : []),
  ...imageUrlsOf(detail.images),
];

/** Every signed URL on a map answer: the photos with coordinates. */
const mapUrlsOf = (map) => map.flatMap((tour) => imageUrlsOf(tour.images));

// Signed URLs differ on every read, so the view keeps what they name instead.
function withoutSignedUrls(detail) {
  const { gpxFileUrl, images, ...tour } = detail;
  return {
    ...tour,
    gpxFile: gpxFileUrl ? blobNameOf(gpxFileUrl) : '',
    images: images.map(({ id, lat, lon, url }) => ({ id, lat, lon, blob: blobNameOf(url) })),
  };
}

/** Every signed URL in a data export: each tour's GPX file and photos. */
const exportUrlsOf = (exported) =>
  exported.tours.flatMap((tour) => [
    ...(tour.gpxFileUrl ? [tour.gpxFileUrl] : []),
    ...tour.images.map((image) => image.url),
  ]);

/** Every signed URL of one collection: its chosen and suggested pictures and its cover. */
const collectionUrlsOf = ({ highlights: { chosen, suggested, cover } }) =>
  imageUrlsOf([...chosen, ...suggested, ...(cover ? [cover] : [])]);

/** Every signed URL of the collection list: the covers. */
const coverUrlsOf = ({ collections }) =>
  collections.flatMap(({ coverUrl }) => (coverUrl ? [coverUrl] : []));

const statusOf = async (url) => (await fetch(url)).status;

/** What the owner sees of one tour, plan, collection, trip and their account; whether the blobs read. */
async function ownerView(api, { tourId, planId, collectionId, tripId }) {
  const [tour, tours, plan, plans, collection, trip, collections, profile, exported] =
    await Promise.all([
      api.readJson(`/tours/${tourId}`),
      api.readJson('/tours'),
      api.readJson(`/plans/${planId}`),
      api.readJson('/plans'),
      api.readJson(`/collections/${collectionId}`),
      api.readJson(`/collections/${tripId}`),
      api.readJson('/collections'),
      api.readJson('/me'),
      api.readJson('/me/export'),
    ]);
  return {
    tour: withoutSignedUrls(tour),
    tours,
    plan,
    plans,
    collection: { ...collection, highlights: collectionUrlsOf(collection).map(blobNameOf) },
    trip,
    collections: collections.collections.map(({ coverUrl, ...row }) => ({
      ...row,
      cover: coverUrl ? blobNameOf(coverUrl) : '',
    })),
    profile,
    exportedTours: exported.tours.map(withoutSignedUrls),
    exportedPlans: exported.plans,
    exportedCollections: exported.collections,
    exportedRoutes: exported.collectionRoutes,
    blobStatuses: await Promise.all(signedUrlsOf(tour).map(statusOf)),
  };
}

module.exports = {
  blobNameOf,
  signedUrlsOf,
  mapUrlsOf,
  exportUrlsOf,
  collectionUrlsOf,
  coverUrlsOf,
  statusOf,
  ownerView,
};
