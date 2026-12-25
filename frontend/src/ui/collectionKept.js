import { state } from './state.js';

// Only this tab's storage, as for an unsaved plan (keptDraft.js). Rename when the operations change.
const STORAGE_KEY = 'bb-unsaved-collections';

const NOTHING = { riderId: '', collections: {} };

// Dev auth has no Entra account.
const riderId = () => state.user.accountId ?? state.user.id;

function read() {
  try {
    const kept = JSON.parse(sessionStorage.getItem(STORAGE_KEY));
    return kept?.riderId === riderId() ? kept : NOTHING;
  } catch (error) {
    console.warn(error);
    return NOTHING;
  }
}

/** The changes to this collection that were not saved, for whoever is signed in now. */
export const keptChanges = (collectionId) => read().collections[collectionId];

export const keptCollectionIds = () => Object.keys(read().collections);

/** @param {string} collectionId @param {object | null} unsaved null for nothing */
export function keepChanges(collectionId, unsaved) {
  // What was kept when the session ended waits for the sign-in.
  if (!state.user) return;
  const collections = { ...read().collections, [collectionId]: unsaved };
  if (!unsaved) delete collections[collectionId];
  if (Object.keys(collections).length === 0) {
    forgetKeptChanges();
    return;
  }
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ riderId: riderId(), collections }));
  } catch (error) {
    console.warn(error); // blocked or full: the changes are then lost with the page
  }
}

export function forgetKeptChanges() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    console.warn(error);
  }
}
