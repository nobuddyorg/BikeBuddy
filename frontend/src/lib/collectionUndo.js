// @ts-check

import { itemIdsOf } from './collectionItems.js';

/** @typedef {import('./collections.js').Collection} Collection */
/** @typedef {import('./collections.js').Operation} Operation */
/** @typedef {import('./collections.js').Photo} Photo */

// Undo is a change like any other: whatever was saved since, here or on another device, stays.

/** @param {Photo} one @returns {(other: Photo) => boolean} */
const samePhoto = (one) => (other) => one.tourId === other.tourId && one.imageId === other.imageId;

/** @param {Collection} before @param {(photo: Photo) => boolean} isLost @returns {Operation[]} */
function photosAgain({ highlights, cover }, isLost) {
  const covers = cover && isLost(cover) ? [{ kind: 'chooseCover', ...cover }] : [];
  return [...highlights.filter(isLost).map((photo) => ({ kind: 'star', ...photo })), ...covers];
}

/** From the last one on, so the one each goes before is there by then. @param {Collection} before @param {string[]} ids @returns {Operation[]} */
function placesAgain(before, ids) {
  const order = itemIdsOf(before);
  return order
    .filter((id) => ids.includes(id))
    .toReversed()
    .map((itemId) => ({
      kind: 'moveItem',
      itemId,
      beforeId: order[order.indexOf(itemId) + 1] ?? '',
    }));
}

/**
 * What brings rides and planned routes back to their places, with the photos and texts of the rides.
 *
 * @param {Collection} before the collection as it was
 * @param {string[]} itemIds what was taken out
 * @returns {Operation[]}
 */
export function undoRemoval(before, itemIds) {
  const isRemoved = (/** @type {{ tourId: string }} */ { tourId }) => itemIds.includes(tourId);
  const texts = before.texts
    .filter(isRemoved)
    .map(({ tourId, ...text }) => ({ kind: 'write', tourId, texts: text }));
  const [tourIds, planIds] = [before.tourIds, before.planIds].map((ids) =>
    ids.filter((id) => itemIds.includes(id)),
  );
  return [
    { kind: 'add', tourIds, planIds },
    ...placesAgain(before, itemIds),
    ...texts,
    ...photosAgain(before, isRemoved),
  ];
}

/**
 * What puts a planned route back that a ride took the place of.
 *
 * @param {Collection} before the collection as it was
 * @param {{ planId: string, tourId: string }} pair
 * @returns {Operation[]}
 */
export function undoRiddenPlan(before, { planId, tourId }) {
  const wasHeld = before.tourIds.includes(tourId);
  return [
    ...(wasHeld ? [] : [{ kind: 'remove', itemIds: [tourId] }]),
    { kind: 'add', planIds: [planId] },
    ...placesAgain(before, [planId, tourId]),
  ];
}

/**
 * What brings back a photo after "Not this one".
 *
 * @param {Collection} before the collection as it was
 * @param {Photo} photo
 * @returns {Operation[]}
 */
export function undoDismissal(before, photo) {
  const isIt = samePhoto(photo);
  // A star takes it off the list of unwanted ones, also one that was only suggested.
  const wanted = [
    { kind: 'star', ...photo },
    { kind: 'unstar', ...photo },
  ];
  return [...wanted, ...photosAgain(before, isIt)];
}
