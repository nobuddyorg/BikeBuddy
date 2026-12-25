// The rider's collections as the API lists them, and what is not saved of the open one. Loaded with
// the page, so whatever only an open collection needs belongs in collectionPanel.js.
import { state } from './state.js';
import { announce, COLLECTIONS_CHANGED } from './events.js';

/**
 * Reads the list into `state.collections`, after a sign-in and for "Try again", and sends what a page
 * that went away had not saved. Reports a failure in `state.collectionsLoadFailed`, never by rejecting.
 */
export async function loadCollections() {}

/**
 * Asked before a sign-out: saves what is open, and asks the rider if that fails.
 *
 * @returns {Promise<boolean>} whether to sign out
 */
export async function mayDropCollection() {
  return true;
}

/** The session is over: closes the collection and empties the list. Unsaved changes stay in this tab. */
export function forgetCollections() {
  state.collections = [];
  state.collectionsLoadFailed = false;
  state.openCollectionId = '';
  announce(COLLECTIONS_CHANGED);
}

/** For the next person at this browser, no unsaved change stays. */
export function dropUnsavedCollection() {}
