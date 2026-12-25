// The rider's collections as the API lists them, and what is not saved of the open one. Loaded with
// the page, so whatever only an open collection needs belongs in collectionPanel.js.
import { collectionKey } from '../lib/collectionSummaries.js';
import { state } from './state.js';
import { announce, COLLECTIONS_CHANGED } from './events.js';
import { fetchCollections } from './collectionRequests.js';
import { forgetKeptChanges, keptCollectionIds } from './collectionKept.js';
import { pendingKeys } from './undoableAction.js';

let listing = Promise.resolve();
// Only once something has been changed or opened.
let saving;

/** Before anything that changes a collection is loaded: only what came this way ends with the session. */
export async function loadSaving() {
  saving ??= await import('./collectionSaving.js');
  return saving;
}

async function readList() {
  const { answer } = await fetchCollections();
  // Signed out meanwhile: the next person at this browser sees none of them.
  if (!state.user) return;
  state.collectionsLoadFailed = answer === undefined;
  // One deleted within the Undo window is gone for the rider, whatever the server still says.
  const pending = pendingKeys();
  const listed = answer?.collections ?? state.collections;
  // A page left open while BikeBuddy moves on may be told of kinds it cannot show.
  state.collections = listed.filter(
    ({ id, kind }) => kind === 'collection' && !pending.has(collectionKey(id)),
  );
  announce(COLLECTIONS_CHANGED);
}

async function sendKeptChanges() {
  if (!state.user) return;
  const collectionIds = keptCollectionIds();
  if (collectionIds.length === 0) return;
  const { holdCollection } = await loadSaving();
  await Promise.all(collectionIds.map(holdCollection));
}

/**
 * Reads the list into `state.collections`, after a sign-in and for "Try again", and sends what a page
 * that went away had not saved. Reports a failure in `state.collectionsLoadFailed`, never by rejecting.
 */
export async function loadCollections() {
  listing = readList();
  await listing;
  await sendKeptChanges();
}

/** Resolves once the list has been read, or could not be. */
export const whenCollectionsListed = () => listing;

/**
 * Asked before a sign-out: saves what is open, and asks the rider if that fails.
 *
 * @returns {Promise<boolean>} whether to sign out
 */
export async function mayDropCollection() {
  return saving ? saving.mayDropChanges() : true;
}

/** The session is over: closes the collection and empties the list. Unsaved changes stay in this tab. */
export function forgetCollections() {
  saving?.stopSaving();
  state.collections = [];
  state.collectionsLoadFailed = false;
  state.openCollectionId = '';
  announce(COLLECTIONS_CHANGED);
}

/** For the next person at this browser, no unsaved change stays. */
export function dropUnsavedCollection() {
  saving?.stopSaving();
  forgetKeptChanges();
}
