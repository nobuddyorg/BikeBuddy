// @ts-check

import { validateImageUpload } from './files.js';

export const MAX_WAITING_PHOTOS = 30;

/**
 * A photo on this device until its day has a ride. `id` is also the id it gets there, so that it can be
 * sent again after an answer that got lost. `tourId` is the ride it was given to: that may hold it already.
 *
 * @typedef {{ id: string, riderId: string, tripId: string, dayId: string, picture: File, tourId?: string }} WaitingPhoto
 */
/** @typedef {{ key: string, params: Record<string, number> }} Problem */
/** @typedef {{ dayId: string, number: number, photos: WaitingPhoto[] }} WaitingDay `number` is 0 for days that are no longer ridden */

/** @param {Problem[]} problems */
const withoutRepeats = (problems) => [...new Map(problems.map((one) => [one.key, one])).values()];

/**
 * Which of the chosen files can wait, and what to say about the others, each thing once.
 *
 * @param {{ files: File[], waitingCount: number }} choice `waitingCount` is that of the whole device
 * @returns {{ files: File[], problems: Problem[] }}
 */
export function planWaiting({ files, waitingCount }) {
  const problems = files.flatMap(validateImageUpload);
  const pictures = files.filter((file) => validateImageUpload(file).length === 0);
  const room = Math.max(0, MAX_WAITING_PHOTOS - waitingCount);
  const full = { key: 'waiting.full', params: {} };
  return {
    files: pictures.slice(0, room),
    problems: withoutRepeats([...problems, ...(pictures.length > room ? [full] : [])]),
  };
}

/**
 * The photos of a trip by their days in its order; those whose day is skipped or gone come last, together.
 *
 * @param {{ photos: WaitingPhoto[], numbers: Map<string, number> }} trip `numbers` by day
 * @returns {WaitingDay[]}
 */
export function waitingByDay({ photos, numbers }) {
  const days = [...numbers].map(([dayId, number]) => ({
    dayId,
    number,
    photos: photos.filter((photo) => photo.dayId === dayId),
  }));
  const ofNoDay = photos.filter(({ dayId }) => !numbers.has(dayId));
  return [...days, { dayId: '', number: 0, photos: ofNoDay }].filter(
    (day) => day.photos.length > 0,
  );
}

/**
 * The ride of a day that a photo belongs to: the last one that had begun when it was taken.
 *
 * @template {{ createdAt: string }} R
 * @param {{ rides: R[], takenAtMs: number }} photo `rides` holds at least one
 * @returns {R}
 */
export function rideOfPhoto({ rides, takenAtMs }) {
  const inOrder = rides.toSorted(
    (one, other) => Date.parse(one.createdAt) - Date.parse(other.createdAt),
  );
  return inOrder.findLast(({ createdAt }) => Date.parse(createdAt) <= takenAtMs) ?? inOrder[0];
}

/**
 * Of those that were given to a ride, the one that was taken first, so that they stand there in order.
 *
 * @param {WaitingPhoto[]} photos @returns {WaitingPhoto | undefined}
 */
export const nextToSend = (photos) =>
  photos
    .filter(({ tourId }) => tourId)
    .toSorted((one, other) => one.picture.lastModified - other.picture.lastModified)[0];

// The API says these before it stores anything, so a photo it says them about is nowhere but here.
const RIDE_REFUSALS = ['errors.tourImageLimit', 'errors.tourNotFound', 'errors.storageLimit'];
const PHOTO_REFUSALS = ['errors.imageUnreadable', 'errors.imageType', 'errors.fileSize'];

/**
 * What to do with a photo that was not added: `later` where nobody knows whether it was, `ride` where the
 * ride takes no more photos, `photo` where it takes only this one not.
 *
 * @param {string} message @returns {'later' | 'ride' | 'photo'}
 */
export function refusalOf(message) {
  if (RIDE_REFUSALS.includes(message)) return 'ride';
  return PHOTO_REFUSALS.includes(message) ? 'photo' : 'later';
}
