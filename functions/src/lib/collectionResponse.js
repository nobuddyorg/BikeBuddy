// @ts-check
'use strict';

const { imageBlobName, thumbnailBlobName } = require('./blobNames');
const { toRouteSummary } = require('./dayRoute');
const { suggestHighlights, coverOf } = require('./highlights');
const { signedOwnCover } = require('./ownCover');
const { toPlanOutlineResponse } = require('./plan');
const { roundToTenth } = require('./plannedRouteResponse');
const { dayRoutesOf } = require('./routeFingerprint');
const { isGeotagged, toSignedImage } = require('./tourImages');
const { tourName } = require('./tourResponse');
const { readDays } = require('./trip');

/**
 * `signUrl` signs a blob name, always built from the caller's own `userId`, never a stored name.
 *
 * @typedef {{ userId: string, signUrl: (blobName: string) => Promise<string> }} Signing
 * @typedef {import('./highlights').PictureReference} PictureReference
 */

/** What creating and saving answer: the version the next save names, and a trip's routes by day. */
const toSavedCollectionResponse = (document) => ({
  id: document.id,
  revision: document.revision,
  updatedAt: document.updatedAt,
  ...(document.kind === 'trip' && { dayRoutes: dayRoutesOf(document) }),
});

/** The rides of each day that is to be ridden; a rest day is none. @param {any} trip @returns {string[][]} */
function ridesByDay(trip) {
  const ridesOf = new Map(trip.days.map(({ id, tourIds = [] }) => [id, tourIds]));
  return readDays(trip)
    .filter(({ kind }) => kind !== 'rest')
    .map(({ dayId }) => ridesOf.get(dayId));
}

/** @param {{ archived?: boolean }} row nothing for one that is not put away */
const archivedOf = ({ archived }) => (archived ? { archived } : {});

/** What a rider may look for: where it starts, its days, stops and hotels. @param {any} trip */
function placesOf({ start, days, stays }) {
  const names = [
    start.name,
    ...days.flatMap(({ title, stops, end }) => [title, ...stops.map(({ name }) => name), end.name]),
    ...stays.flatMap(({ name, address }) => [name, address]),
  ];
  return [...new Set(names.filter(Boolean))];
}

/** @param {{ days: { tourIds?: string[] }[] }} trip */
const ridesOfTrip = ({ days }) => days.flatMap(({ tourIds = [] }) => tourIds);

/** The rides of a collection or a trip. @param {any} row @returns {string[]} */
const ridesOfRow = (row) => (row.kind === 'trip' ? ridesOfTrip(row) : row.tourIds);

// With the fields every row has, so that what counts tours need not ask for the kind.
function toTripSummary(trip, { distanceKm, coverUrl }) {
  const { id, kind, name, startDate, days, updatedAt } = trip;
  const tourIds = ridesOfTrip(trip);
  return {
    id,
    kind,
    name,
    ...(startDate && { startDate }),
    dayCount: days.length,
    ridesByDay: ridesByDay(trip),
    ...(distanceKm !== undefined && { distanceKm: roundToTenth(distanceKm) }),
    places: placesOf(trip),
    tourCount: tourIds.length,
    tourIds,
    updatedAt,
    ...archivedOf(trip),
    ...(coverUrl && { coverUrl }),
  };
}

/** The same as in the open collection; a trip has no highlights. @param {any} row @param {Map<string, any>} toursById */
function coverOfRow(row, toursById) {
  const { cover, highlights: chosen = [], dismissedImages: dismissed = [] } = row;
  const tours = ridesOfRow(row)
    .map((/** @type {string} */ id) => toursById.get(id))
    .filter(Boolean);
  return coverOf({
    tours,
    cover,
    chosen,
    suggested: suggestHighlights({ tours, chosen, dismissed }),
  });
}

/** The rider's own picture, else a photo of the rides. @param {any} row @param {Signing & { toursById: Map<string, any> }} known */
async function coverUrlOf(row, { toursById, userId, signUrl }) {
  const ownCover = await signedOwnCover(row, { userId, signUrl });
  if (ownCover) return ownCover.thumbUrl;
  const cover = coverOfRow(row, toursById);
  return cover && signUrl(thumbnailBlobName(imageBlobName({ ...cover, userId })));
}

/**
 * A row of the list.
 *
 * @param {any} row a collection's or a trip's
 * @param {Signing & { distanceKm?: number, toursById: Map<string, any> }} known `distanceKm` of a
 *   trip whose routes are all there; `toursById` with the photos of all rides that are in one
 */
async function toCollectionSummary(row, { distanceKm, ...covers }) {
  const coverUrl = await coverUrlOf(row, covers);
  if (row.kind === 'trip') return toTripSummary(row, { distanceKm, coverUrl });
  const { id, kind, name, tourIds, planIds = [], updatedAt, rule } = row;
  return {
    id,
    kind,
    name,
    tourCount: tourIds.length,
    tourIds,
    planIds,
    updatedAt,
    ...(rule && { rule }),
    ...archivedOf(row),
    ...(coverUrl && { coverUrl }),
  };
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

// Without what names a tour, plan or photo that is gone, so the next save forgets it.
function toCollectionResponse(document, { tours, plans }) {
  const tourIds = tours.map(({ id }) => id);
  const planIds = plans.map(({ id }) => id);
  const isHeld = (id) => tourIds.includes(id) || planIds.includes(id);
  const exists = ({ tourId, imageId }) =>
    tours.find(({ id }) => id === tourId)?.images?.some(({ id }) => id === imageId);
  return {
    id: document.id,
    kind: document.kind,
    name: document.name,
    description: document.description,
    order: document.order,
    tourIds,
    planIds,
    ...(document.itemOrder && { itemOrder: document.itemOrder.filter(isHeld) }),
    highlights: document.highlights.filter(exists),
    dismissedImages: document.dismissedImages,
    ...(document.cover && exists(document.cover) && { cover: document.cover }),
    texts: document.texts.filter(({ tourId }) => tourIds.includes(tourId)),
    ...(document.rule && { rule: document.rule }),
    ...archivedOf(document),
    revision: document.revision,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  };
}

/**
 * @param {{ document: any, tours: any[], plans: any[] }} stored the tours and the plans each in the
 *   collection's own order
 * @param {Signing} signing
 */
async function toCollectionDetailResponse({ document, tours, plans }, { userId, signUrl }) {
  const collection = toCollectionResponse(document, { tours, plans });
  const { highlights: chosen, dismissedImages: dismissed } = collection;
  const suggested = suggestHighlights({ tours, chosen, dismissed });
  const cover = coverOf({ tours, cover: collection.cover, chosen, suggested });
  const sign = async ({ tourId, imageId }) => {
    const { url, thumbUrl } = await toSignedImage({ id: imageId }, { userId, tourId, signUrl });
    return { tourId, imageId, url, thumbUrl };
  };
  return {
    collection,
    tours: tours.map(toCollectionTour),
    plans: plans.map(toPlanOutlineResponse),
    highlights: {
      chosen: await Promise.all(chosen.map(sign)),
      suggested: await Promise.all(suggested.map(sign)),
      ...(cover && { cover: await sign(cover) }),
    },
  };
}

const TRIP_FIELDS = [
  'id',
  'kind',
  'name',
  'description',
  'startDate',
  'start',
  'defaults',
  'days',
  'stays',
  'ideas',
  'calendarSequence',
  'list',
  'costs',
  'papers',
  'cover',
  'archived',
  'revision',
  'createdAt',
  'updatedAt',
];

// Without a ride that is gone, so the next save forgets it.
function toTripDay({ tourIds = [], ...day }, ownTourIds) {
  const existing = tourIds.filter((tourId) => ownTourIds.includes(tourId));
  return { ...day, ...(existing.length > 0 && { tourIds: existing }) };
}

/**
 * @param {any} document a trip
 * @param {{ routes: any[], ownTourIds: string[] }} stored the routes there are for its days, the app
 *   asks for the others one by one; and which of its rides the caller has
 */
const toTripDetailResponse = (document, { routes, ownTourIds }) => ({
  collection: {
    ...Object.fromEntries(
      TRIP_FIELDS.filter((field) => document[field] !== undefined).map((field) => [
        field,
        document[field],
      ]),
    ),
    days: document.days.map((day) => toTripDay(day, ownTourIds)),
  },
  dayRoutes: dayRoutesOf(document),
  routes: routes.map(toRouteSummary),
});

module.exports = {
  ridesOfRow,
  toSavedCollectionResponse,
  toCollectionSummary,
  toTripDetailResponse,
  toCollectionDetailResponse,
};
