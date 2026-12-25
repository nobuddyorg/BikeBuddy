// @ts-check

import { lineColour } from './lineColours.js';

/** @typedef {{ tourId: string, imageId: string }} Photo */
/** @typedef {{ tourId: string, title: string, text: string, quote: string }} RideText */
/**
 * @typedef {{
 *   kind: string, name: string, description: string, order: 'date' | 'own', tourIds: string[],
 *   highlights: Photo[], dismissedImages: string[], cover?: Photo, texts: RideText[],
 * }} Collection
 */
/**
 * @typedef {{
 *   id: string, name: string, createdAt: string, distance?: number | null, elevationGain?: number | null,
 *   maxElevation?: number | null, movingSeconds?: number | null,
 * }} Tour
 */
/** @typedef {{ kind: string } & Record<string, any>} Operation one of OPERATIONS with its values */

/** The API refuses more of each. */
export const MAX_COLLECTION_TOURS = 200;
export const MAX_HIGHLIGHTS = 60;
// The oldest fall off, and may be suggested again.
const MAX_DISMISSED_IMAGES = 500;

/** @param {{ id: string, name: string, tourIds: string[] }} start */
export const newCollection = ({ id, name, tourIds }) => ({
  id,
  kind: 'collection',
  name,
  description: '',
  order: /** @type {const} */ ('date'),
  tourIds,
  highlights: [],
  dismissedImages: [],
  texts: [],
});

/** What a save sends of it: the rest is the API's own. @param {Collection} collection */
export const collectionBody = ({
  kind,
  name,
  description,
  order,
  tourIds,
  highlights,
  dismissedImages,
  cover,
  texts,
}) => ({
  kind,
  name,
  description,
  order,
  tourIds,
  highlights,
  dismissedImages,
  ...(cover && { cover }),
  texts,
});

/**
 * The rides of a collection in its order, each with its number and its line; a deleted tour is left
 * out, and leaves no gap.
 *
 * @template {Tour} T
 * @param {{ collection: Collection, tours: T[] }} held
 */
export function collectionRides({ collection, tours }) {
  const toursById = new Map(tours.map((tour) => [tour.id, tour]));
  const rides = collection.tourIds.flatMap((tourId) => toursById.get(tourId) ?? []);
  if (collection.order === 'date') {
    rides.sort((one, other) => one.createdAt.localeCompare(other.createdAt));
  }
  return rides.map((tour, index) => ({ tour, number: index + 1, ...lineColour(index) }));
}

/** @param {number} one @param {number} other */
const add = (one, other) => one + other;
/** @param {number} one @param {number} other */
const higher = (one, other) => Math.max(one, other);

/** Unknown without a known value, which is not zero. @param {number[]} values @param {typeof add} join */
const joined = (values, join) => (values.length > 0 ? values.reduce(join) : undefined);

/** The sums over tours, each of what is known, with the first and the last date. @param {Tour[]} tours */
export function collectionTotals(tours) {
  const known = (
    /** @type {'distance' | 'elevationGain' | 'maxElevation' | 'movingSeconds'} */ field,
  ) => tours.map((tour) => tour[field]).filter((value) => typeof value === 'number');
  const dates = tours.map(({ createdAt }) => createdAt).sort();
  return {
    count: tours.length,
    distance: joined(known('distance'), add),
    elevationGain: joined(known('elevationGain'), add),
    movingSeconds: joined(known('movingSeconds'), add),
    maxElevation: joined(known('maxElevation'), higher),
    from: dates[0],
    to: dates[dates.length - 1],
  };
}

/** @param {Photo} photo @returns {(other: Photo) => boolean} */
const isPhoto = (photo) => (other) =>
  other.tourId === photo.tourId && other.imageId === photo.imageId;
/** @param {any} operation @returns {Photo} */
const asPhoto = ({ tourId, imageId }) => ({ tourId, imageId });
/** @param {Photo[]} photos @param {Photo} photo */
const withoutPhoto = (photos, photo) => photos.filter((other) => !isPhoto(photo)(other));

/** @param {Collection} collection @param {(photo: Photo) => boolean} isDropped */
function withoutCover({ cover, ...collection }, isDropped) {
  return cover && !isDropped(cover) ? { ...collection, cover } : collection;
}

/** @param {string[]} ids @param {string[]} added */
const withIds = (ids, added) => [...new Set([...ids, ...added])];

/** @typedef {(collection: Collection, operation: Operation) => boolean} Condition */
/** @typedef {(collection: Collection, operation: Operation) => Collection} Change */

const always = () => true;
/** @type {Condition} */
const holdsRide = ({ tourIds }, { tourId }) => tourIds.includes(tourId);
const NO_TEXT = { title: '', text: '', quote: '' };

// Each names what it is about and never a position, so it also fits what another device made of the
// collection since; one that is applied twice changes nothing the second time.
/** @type {Record<string, { isPossible: Condition, change: Change }>} */
const OPERATIONS = {
  /** `{ name }`; the API stores none without one */
  rename: {
    isPossible: (_collection, { name }) => name.trim() !== '',
    change: (collection, { name }) => ({ ...collection, name }),
  },

  /** `{ description }` */
  describe: {
    isPossible: always,
    change: (collection, { description }) => ({ ...collection, description }),
  },

  sortByDate: { isPossible: always, change: (collection) => ({ ...collection, order: 'date' }) },

  /** `{ tourIds }`: the order on screen; a ride another device added since goes last */
  sortByHand: {
    isPossible: always,
    change: (collection, { tourIds }) => {
      const held = tourIds.filter((/** @type {string} */ id) => collection.tourIds.includes(id));
      return { ...collection, order: 'own', tourIds: withIds(held, collection.tourIds) };
    },
  },

  /** `{ tourId, beforeId }`: goes before that ride, or last with ''; only seen in the rider's own order */
  moveRide: {
    isPossible: ({ tourIds }, { tourId, beforeId }) =>
      ['', ...tourIds].includes(beforeId) && tourIds.includes(tourId) && tourId !== beforeId,
    change: (collection, { tourId, beforeId }) => {
      const others = collection.tourIds.filter((id) => id !== tourId);
      const index = beforeId === '' ? others.length : others.indexOf(beforeId);
      return { ...collection, tourIds: others.toSpliced(index, 0, tourId) };
    },
  },

  /** `{ tourIds }`: all of them, or none if they are too many */
  addRides: {
    isPossible: (collection, { tourIds }) =>
      withIds(collection.tourIds, tourIds).length <= MAX_COLLECTION_TOURS,
    change: (collection, { tourIds }) => ({
      ...collection,
      tourIds: withIds(collection.tourIds, tourIds),
    }),
  },

  /** `{ tourIds }`, with all that was chosen or written about them */
  removeRides: {
    isPossible: always,
    change: (collection, { tourIds }) => {
      const isRemoved = (/** @type {{ tourId: string }} */ { tourId }) => tourIds.includes(tourId);
      return {
        ...withoutCover(collection, isRemoved),
        tourIds: collection.tourIds.filter((tourId) => !isRemoved({ tourId })),
        highlights: collection.highlights.filter((photo) => !isRemoved(photo)),
        texts: collection.texts.filter((text) => !isRemoved(text)),
      };
    },
  },

  /** `{ tourId, imageId }`: among the highlights, also one that was not wanted before */
  star: {
    isPossible: (collection, operation) =>
      holdsRide(collection, operation) &&
      withoutPhoto(collection.highlights, asPhoto(operation)).length < MAX_HIGHLIGHTS,
    change: (collection, operation) => ({
      ...collection,
      highlights: [...withoutPhoto(collection.highlights, asPhoto(operation)), asPhoto(operation)],
      dismissedImages: collection.dismissedImages.filter((id) => id !== operation.imageId),
    }),
  },

  /** `{ tourId, imageId }`: may still be suggested */
  unstar: {
    isPossible: always,
    change: (collection, operation) => ({
      ...collection,
      highlights: withoutPhoto(collection.highlights, asPhoto(operation)),
    }),
  },

  /** `{ tourId, imageId }` */
  chooseCover: {
    isPossible: holdsRide,
    change: (collection, operation) => ({ ...collection, cover: asPhoto(operation) }),
  },

  /** `{ tourId, imageId }`: neither highlight nor cover, and not suggested again */
  dismiss: {
    isPossible: holdsRide,
    change: (collection, operation) => ({
      ...withoutCover(collection, isPhoto(asPhoto(operation))),
      highlights: withoutPhoto(collection.highlights, asPhoto(operation)),
      dismissedImages: withIds(collection.dismissedImages, [operation.imageId]).slice(
        -MAX_DISMISSED_IMAGES,
      ),
    }),
  },

  /** `{ tourId, texts }`: `title`, `text` and `quote`, or only those that changed */
  write: {
    isPossible: holdsRide,
    change: (collection, { tourId, texts }) => {
      const isAbout = (/** @type {RideText} */ text) => text.tourId === tourId;
      const before = collection.texts.find(isAbout);
      const { title, text, quote } = { ...NO_TEXT, ...before, ...texts };
      const others = collection.texts.filter((other) => !isAbout(other));
      const isEmpty = [title, text, quote].every((part) => part.trim() === '');
      return {
        ...collection,
        texts: isEmpty ? others : [...others, { tourId, title, text, quote }],
      };
    },
  },
};

/**
 * What a collection becomes, with whatever else the document holds, for createSaveQueue. What is not possible is skipped and answered: its
 * ride is gone, or there is no room for more.
 *
 * @template {Collection} C
 * @param {C} collection
 * @param {Operation[]} operations
 * @returns {{ document: C, skipped: Operation[] }}
 */
export function applyOperations(collection, operations) {
  /** @type {Operation[]} */
  const skipped = [];
  /** @type {any} */
  let document = collection;
  for (const operation of operations) {
    const { isPossible, change } = OPERATIONS[operation.kind];
    if (isPossible(document, operation)) document = change(document, operation);
    else skipped.push(operation);
  }
  return { document, skipped };
}
