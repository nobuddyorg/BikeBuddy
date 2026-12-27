// The changes to collections and trips that are not saved yet, for the next page of the same rider. Those
// of a collection last as long as this tab, as an unsaved plan does (keptDraft.js). Those of a trip stay on
// the device as well, since a phone on the road closes the page long before there is a network.
import { offlineStore } from './offlineStore.js';
import { riderId } from './rider.js';
import { state } from './state.js';

// Rename when the operations change.
const STORAGE_KEY = 'bb-changed-collections';
/** Held by a page with unsaved trips as long as it lives, so that no other takes them for its own. */
const PAGE_LOCK = 'bb-page-';
const TAKING_LOCK = 'bb-take-changes';

/** `onDevice`: the trips whose changes in this tab's storage are on the device in the same state. */
const NOTHING = { riderId: '', pageId: '', collections: {}, trips: {}, onDevice: [] };

const pageId = crypto.randomUUID();

// What this page has kept itself, also where the storage of the tab is full or blocked.
let ownKept = NOTHING;

function readTab() {
  if (ownKept.riderId !== '' && ownKept.riderId === riderId()) return ownKept;
  try {
    const kept = JSON.parse(sessionStorage.getItem(STORAGE_KEY));
    return kept?.riderId === riderId() ? { ...NOTHING, ...kept } : NOTHING;
  } catch (error) {
    console.warn(error);
    return NOTHING;
  }
}

function forgetTab() {
  ownKept = NOTHING;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    console.warn(error);
  }
}

/** @param {object} changes to what this tab keeps */
function writeTab(changes) {
  const kept = { ...readTab(), ...changes, riderId: riderId(), pageId };
  if ([kept.collections, kept.trips].every((unsavedById) => !Object.keys(unsavedById).length)) {
    forgetTab();
    return;
  }
  ownKept = kept;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(kept));
  } catch (error) {
    console.warn(error); // blocked or full: those of a collection are then lost with the page
  }
}

/** @param {Record<string, object>} before @param {{ id: string, unsaved: object | null }} change */
function withChange(before, { id, unsaved }) {
  const after = { ...before, [id]: unsaved };
  if (!unsaved) delete after[id];
  return after;
}

export const keptCollections = {
  /** Resolves once `get` and `ids` know all there is. */
  whenRead: async () => {},

  get: (id) => readTab().collections[id],

  ids: () => Object.keys(readTab().collections),

  /** @param {string} id @param {object | null} unsaved null for nothing */
  keep(id, unsaved) {
    // What was kept when the session ended waits for the sign-in.
    if (state.user) writeTab({ collections: withChange(readTab().collections, { id, unsaved }) });
  },
};

let isPageLocked = false;
function lockPage() {
  if (isPageLocked) return;
  isPageLocked = true;
  navigator.locks?.request(PAGE_LOCK + pageId, () => new Promise(() => {}));
}

const recordId = (tripId) => `${tripId} ${pageId}`;

/** Rejects where the device cannot keep it. */
async function putOnDevice(tripId) {
  const unsaved = readTab().trips[tripId];
  const id = recordId(tripId);
  const changedAtMs = Date.now();
  await offlineStore.changes.put({
    id,
    riderId: riderId(),
    tripId,
    pageId,
    unsaved,
    changedAtMs,
  });
  // Changed meanwhile, the next one is on its way.
  if (readTab().trips[tripId] !== unsaved) return;
  writeTab({ onDevice: [...new Set([...readTab().onDevice, tripId])] });
}

// One after the other, as a later change of a trip must not be overtaken by an earlier one.
let writing = Promise.resolve();
function writeDevice(tripId) {
  writing = writing
    .then(() =>
      readTab().trips[tripId] ? putOnDevice(tripId) : offlineStore.changes.remove(recordId(tripId)),
    )
    .catch((error) => console.warn(error)); // then they last as long as this tab
}

async function pagesAlive() {
  const { held = [] } = (await navigator.locks?.query()) ?? {};
  return held.flatMap(({ name }) =>
    name.startsWith(PAGE_LOCK) ? name.slice(PAGE_LOCK.length) : [],
  );
}

/** Makes the changes of the pages that are gone those of this page. */
async function takeOver() {
  const tab = readTab();
  const [records, alive] = await Promise.all([offlineStore.changes.of(riderId()), pagesAlive()]);
  // In this tab's storage are those of the page it showed before, and newer ones than on the device.
  const isOfTab = (record) => record.pageId === tab.pageId;
  const left = records
    .filter((record) => !isOfTab(record) && !alive.includes(record.pageId))
    .toSorted((one, other) => one.changedAtMs - other.changedAtMs);
  // On the device once and gone from there: another page has taken them, and sent them.
  const isTaken = (tripId) =>
    tab.onDevice.includes(tripId) &&
    !records.some((record) => isOfTab(record) && record.tripId === tripId);
  const ofTab = Object.entries(tab.trips).filter(([tripId]) => !isTaken(tripId));
  const found = [...left, ...ofTab.map(([tripId, unsaved]) => ({ tripId, unsaved }))];
  // Hardly ever, so not with the page.
  const { joinUnsaved } = found.length > 0 ? await import('../lib/offlineTrip.js') : {};
  const tripIds = [...new Set(found.map(({ tripId }) => tripId))];
  const unsavedOf = (id) =>
    joinUnsaved(found.filter(({ tripId }) => tripId === id).map(({ unsaved }) => unsaved));
  if (tripIds.length > 0) lockPage();
  writeTab({ trips: Object.fromEntries(tripIds.map((id) => [id, unsavedOf(id)])), onDevice: [] });
  await Promise.all(tripIds.map(putOnDevice));
  // Only now, so that a page that goes away here has lost nothing.
  const done = records.filter(
    (record) => record.pageId !== pageId && (isOfTab(record) || left.includes(record)),
  );
  await Promise.all(done.map(({ id }) => offlineStore.changes.remove(id)));
}

const takeOverAlone = () =>
  navigator.locks ? navigator.locks.request(TAKING_LOCK, takeOver) : takeOver();

/** Whose changes have been read, and until when to wait for it. */
let reading = { riderId: '', done: Promise.resolve() };

export const keptTrips = {
  whenRead() {
    if (reading.riderId !== riderId()) {
      // Where nothing can be read, those in this tab are left.
      const done = takeOverAlone().catch((error) => console.warn(error));
      reading = { riderId: riderId(), done };
    }
    return reading.done;
  },

  get: (id) => readTab().trips[id],

  ids: () => Object.keys(readTab().trips),

  /** @param {string} id @param {object | null} unsaved null for nothing */
  keep(id, unsaved) {
    if (!state.user) return;
    const { trips, onDevice } = readTab();
    if (!unsaved && !trips[id]) return;
    if (unsaved) lockPage();
    writeTab({
      trips: withChange(trips, { id, unsaved }),
      onDevice: onDevice.filter((tripId) => tripId !== id),
    });
    writeDevice(id);
  },

  /** The trips that another tab has not saved yet. @returns {Promise<string[]>} */
  async inOtherTabs() {
    const records = await offlineStore.changes.of(riderId());
    return records.filter((record) => record.pageId !== pageId).map(({ tripId }) => tripId);
  },
};

export function forgetKeptChanges() {
  reading = { riderId: '', done: Promise.resolve() };
  forgetTab();
}
