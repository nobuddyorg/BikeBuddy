// @ts-check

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

/**
 * What brings rides back to their places, with their photos and texts.
 *
 * @param {Collection} before the collection as it was
 * @param {string[]} tourIds the rides that were taken out
 * @returns {Operation[]}
 */
export function undoRemoval(before, tourIds) {
  const isRemoved = (/** @type {{ tourId: string }} */ { tourId }) => tourIds.includes(tourId);
  const removed = before.tourIds.filter((tourId) => isRemoved({ tourId }));
  // From the last one on, so the ride each goes before is there by then.
  const places = removed.toReversed().map((tourId) => ({
    kind: 'moveRide',
    tourId,
    beforeId: before.tourIds[before.tourIds.indexOf(tourId) + 1] ?? '',
  }));
  const texts = before.texts
    .filter(isRemoved)
    .map(({ tourId, ...text }) => ({ kind: 'write', tourId, texts: text }));
  return [
    { kind: 'addRides', tourIds: removed },
    ...places,
    ...texts,
    ...photosAgain(before, isRemoved),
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
