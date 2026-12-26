// The photos that wait on this device, as this page knows them: read when a trip opens, and changed
// together with the store.
import { fetchCollection } from './collectionRequests.js';
import { isBeingDeleted } from './heldDocuments.js';
import { offline } from './offlineState.js';
import { offlineStore } from './offlineStore.js';
import { riderId } from './rider.js';
import { state } from './state.js';

/** @typedef {import('../lib/photoWaiting.js').WaitingPhoto} WaitingPhoto */

const NOT_FOUND = 404;

/** @type {WaitingPhoto[]} */
let photos = [];

const isMine = (photo) => state.user !== null && photo.riderId === riderId();

/** Of every trip of the rider who is signed in. */
export const keptPhotos = () => photos.filter(isMine);

let lastWork = Promise.resolve();
/** One after the other, or a reading would bring back what is just being taken away. */
function inTurn(work) {
  const done = lastWork.then(work);
  lastWork = done.catch(() => {});
  return done;
}

async function put(photo) {
  // Signed out meanwhile: nothing of theirs is written any more.
  if (isMine(photo)) await offlineStore.photos.put(photo);
}

async function remove(removed) {
  const ids = removed.map(({ id }) => id);
  for (const id of ids) await offlineStore.photos.remove(id);
  photos = photos.filter(({ id }) => !ids.includes(id));
}

/** @param {{ tripId: string, dayId: string, picture: File }} photo @returns {WaitingPhoto} */
export const newPhoto = (photo) => ({ id: crypto.randomUUID(), riderId: riderId(), ...photo });

/** Rejects at the first there is no room for; those before it are kept. @param {WaitingPhoto[]} added */
export const keepPhotos = (added) =>
  inTurn(async () => {
    for (const photo of added) {
      await put(photo);
      photos = [...photos, photo];
    }
  });

/** This page knows it at once, also where the device has no room to note it. @param {WaitingPhoto[]} changed */
export const changePhotos = (changed) =>
  inTurn(async () => {
    photos = photos.map((photo) => changed.find(({ id }) => id === photo.id) ?? photo);
    for (const photo of changed) await put(photo);
  });

/** @param {WaitingPhoto[]} dropped */
export const dropPhotos = (dropped) => inTurn(() => remove(dropped));

/** A trip that is gone takes them along. @param {string} tripId */
export const dropPhotosOfTrip = (tripId) =>
  inTurn(async () => {
    const stored = await offlineStore.photos.of(riderId());
    await remove(stored.filter((photo) => photo.tripId === tripId));
  });

/** Reads them anew, as another tab may have changed them. */
export const loadPhotos = () =>
  inTurn(async () => {
    photos = await offlineStore.photos.of(riderId());
  });

/** Those of trips deleted on another device: only the API can say so, as the list here may be old. */
export async function dropPhotosOfDeletedTrips() {
  const tripIds = new Set(keptPhotos().map(({ tripId }) => tripId));
  const isListed = (tripId) => state.trips.some(({ id }) => id === tripId);
  for (const tripId of tripIds) {
    // Shown from its copy, a trip makes no request.
    if (offline.since() || isListed(tripId) || isBeingDeleted(tripId)) continue;
    const { status } = await fetchCollection(tripId);
    if (status === NOT_FOUND) await dropPhotosOfTrip(tripId);
  }
}
