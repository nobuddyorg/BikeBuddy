// @ts-check

import {
  MAX_COLLECTION_ITEMS,
  inOrder,
  itemIdsOf,
  withIds,
  withItems,
  withPlanRidden,
  withoutItems,
} from './collectionItems.js';
import { hasConditions, withRoom } from './collectionRule.js';

/** @typedef {{ tourId: string, imageId: string }} Photo */
/** @typedef {{ tourId: string, title: string, text: string, quote: string }} RideText */
/**
 * @typedef {{
 *   kind: string, name: string, description: string, order: 'date' | 'own', tourIds: string[],
 *   planIds: string[], itemOrder?: string[],
 *   highlights: Photo[], dismissedImages: string[], cover?: Photo, texts: RideText[],
 *   rule?: import('./collectionRule.js').Rule, archived?: boolean,
 * }} Collection
 */
/**
 * @typedef {{
 *   id: string, name: string, createdAt: string, distance?: number | null, elevationGain?: number | null,
 *   maxElevation?: number | null, movingSeconds?: number | null,
 * }} Tour
 */
/** @typedef {{ kind: string } & Record<string, any>} Operation one of OPERATIONS with its values */

/** The API refuses more. */
export const MAX_HIGHLIGHTS = 60;
// The oldest fall off, and may be suggested again.
const MAX_DISMISSED_IMAGES = 500;
// The oldest fall off, and may come in again by the rule.
const MAX_LEFT_OUT = 200;

/** @param {{ id: string, name: string, tourIds?: string[], planIds?: string[] }} start */
export const newCollection = ({ id, name, tourIds = [], planIds = [] }) => ({
  id,
  kind: 'collection',
  name,
  description: '',
  order: /** @type {const} */ ('date'),
  tourIds,
  planIds,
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
  planIds,
  itemOrder,
  highlights,
  dismissedImages,
  cover,
  texts,
  rule,
  archived,
}) => ({
  kind,
  name,
  description,
  order,
  tourIds,
  // Always named, as a page from before planned routes were held does not.
  planIds,
  ...(itemOrder && { itemOrder }),
  highlights,
  dismissedImages,
  ...(cover && { cover }),
  texts,
  // An empty one ends it.
  ...(rule && { rule }),
  // Named once it was in the archive, or the API would leave it there.
  ...(archived !== undefined && { archived }),
});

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

/** @typedef {(collection: Collection, operation: Operation) => boolean} Condition */
/** @typedef {(collection: Collection, operation: Operation) => Collection} Change */

/** Which rides stay out of a collection that is filled by a rule. @param {Collection} collection @param {(leftOut: string[]) => string[]} change */
function withLeftOut(collection, change) {
  const { rule } = collection;
  if (!rule || !hasConditions(rule)) return collection;
  const { leftOut: before = [], ...conditions } = rule;
  const leftOut = change(before).slice(-MAX_LEFT_OUT);
  return {
    ...collection,
    rule: { ...conditions, ...(leftOut.length > 0 && { leftOut }) },
  };
}

/** Without all that was chosen or written about these. @param {Collection} collection @param {string[]} itemIds */
function withoutAll(collection, itemIds) {
  const isRemoved = (/** @type {{ tourId: string }} */ { tourId }) => itemIds.includes(tourId);
  return {
    ...withoutItems(withoutCover(collection, isRemoved), itemIds),
    highlights: collection.highlights.filter((photo) => !isRemoved(photo)),
    texts: collection.texts.filter((text) => !isRemoved(text)),
  };
}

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

  /** `{ archived }` */
  archive: {
    isPossible: always,
    change: (collection, { archived }) => ({ ...collection, archived }),
  },

  sortByDate: {
    isPossible: always,
    change: (collection) => ({ ...collection, order: 'date' }),
  },

  /** `{ itemIds }`: the order on screen, of rides and planned routes; what another device added since goes last */
  sortByHand: {
    isPossible: always,
    change: (collection, { itemIds }) => ({
      ...inOrder(collection, itemIdsOf({ ...collection, itemOrder: itemIds })),
      order: 'own',
    }),
  },

  /** `{ itemId, beforeId }`: goes before that one, or last with ''; only seen in the rider's own order */
  moveItem: {
    isPossible: (collection, { itemId, beforeId }) => {
      const ids = itemIdsOf(collection);
      return ['', ...ids].includes(beforeId) && ids.includes(itemId) && itemId !== beforeId;
    },
    change: (collection, { itemId, beforeId }) => {
      const others = itemIdsOf(collection).filter((id) => id !== itemId);
      const index = beforeId === '' ? others.length : others.indexOf(beforeId);
      return inOrder(collection, others.toSpliced(index, 0, itemId));
    },
  },

  /** `{ tourIds, planIds }`, one of them or both: all of them, or none if they are too many; what was left out of a rule comes back */
  add: {
    isPossible: (collection, { tourIds, planIds }) =>
      itemIdsOf(withItems(collection, { tourIds, planIds })).length <= MAX_COLLECTION_ITEMS,
    change: (collection, { tourIds = [], planIds }) =>
      withLeftOut(withItems(collection, { tourIds, planIds }), (leftOut) =>
        leftOut.filter((id) => !tourIds.includes(id)),
      ),
  },

  /** `{ itemIds }`: rides, with all that was chosen or written about them, and planned routes; a rule brings none of the rides back */
  remove: {
    isPossible: always,
    change: (collection, { itemIds }) =>
      withLeftOut(withoutAll(collection, itemIds), (leftOut) =>
        withIds(
          leftOut,
          collection.tourIds.filter((id) => itemIds.includes(id)),
        ),
      ),
  },

  /** `{ planId, tourId }`: the ride takes the place of the planned route it was */
  ridePlan: {
    isPossible: ({ planIds, tourIds }, { planId, tourId }) =>
      planIds.includes(planId) || tourIds.includes(tourId),
    change: (collection, { planId, tourId }) =>
      collection.planIds.includes(planId)
        ? withPlanRidden(collection, { planId, tourId })
        : collection,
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

  /** `{ rule, tourIds, goneIds }`, as `ruleChange` (collectionRule.js) makes it: the rides that come in, and those that go */
  setRule: {
    isPossible: always,
    change: (collection, { rule, tourIds, goneIds }) => {
      const left = withoutAll(collection, goneIds);
      return { ...withItems(left, { tourIds: withRoom({ collection: left, tourIds }) }), rule };
    },
  },

  /** `{ tourIds }`: rides that fit the rule, as many as there is room for; not one that was taken out since */
  follow: {
    isPossible: ({ rule }) => hasConditions(rule),
    change: (collection, { tourIds }) => {
      const { leftOut } = /** @type {import('./collectionRule.js').Rule} */ (collection.rule);
      const wanted = tourIds.filter((/** @type {string} */ id) => !leftOut?.includes(id));
      return withItems(collection, { tourIds: withRoom({ collection, tourIds: wanted }) });
    },
  },
};

/**
 * What a collection becomes, with whatever else the document holds, for createSaveQueue. What is not
 * possible is skipped and answered: its ride is gone, or there is no room for more.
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
