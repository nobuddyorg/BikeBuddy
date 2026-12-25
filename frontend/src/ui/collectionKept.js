import { state } from './state.js';

// Only this tab's storage, as for an unsaved plan (keptDraft.js). Rename when the operations change.
const STORAGE_KEY = 'bb-unsaved-collections';

const NOTHING = { riderId: '', collections: {}, trips: {} };

// Dev auth has no Entra account.
const riderId = () => state.user.accountId ?? state.user.id;

function read() {
  try {
    const kept = JSON.parse(sessionStorage.getItem(STORAGE_KEY));
    return kept?.riderId === riderId() ? { ...NOTHING, ...kept } : NOTHING;
  } catch (error) {
    console.warn(error);
    return NOTHING;
  }
}

export function forgetKeptChanges() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    console.warn(error);
  }
}

/** The changes that were not saved, for whoever is signed in now. @param {'collections' | 'trips'} group */
const keptIn = (group) => ({
  get: (id) => read()[group][id],

  ids: () => Object.keys(read()[group]),

  /** @param {string} id @param {object | null} unsaved null for nothing */
  keep(id, unsaved) {
    // What was kept when the session ended waits for the sign-in.
    if (!state.user) return;
    const { collections, trips, [group]: before } = read();
    const own = { ...before, [id]: unsaved };
    if (!unsaved) delete own[id];
    const kept = { riderId: riderId(), collections, trips, [group]: own };
    if ([kept.collections, kept.trips].every((unsavedById) => !Object.keys(unsavedById).length)) {
      forgetKeptChanges();
      return;
    }
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(kept));
    } catch (error) {
      console.warn(error); // blocked or full: the changes are then lost with the page
    }
  },
});

export const keptCollections = keptIn('collections');
export const keptTrips = keptIn('trips');
