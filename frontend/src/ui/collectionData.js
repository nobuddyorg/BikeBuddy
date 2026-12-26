// The rider's collections and trips as the API lists them, and what is not saved of the open one.
// Loaded with the page, so whatever only an open one needs belongs in its panel.
import { collectionKey } from '../lib/collectionSummaries.js';
import * as i18n from './i18n.js';
import { confirmDialog } from './confirm.js';
import { offlineStore } from './offlineStore.js';
import { riderId } from './rider.js';
import { state } from './state.js';
import { announce, COLLECTIONS_CHANGED } from './events.js';
import { fetchCollections } from './collectionRequests.js';
import { forgetKeptChanges, keptCollections, keptTrips } from './collectionKept.js';
import { pendingKeys } from './undoableAction.js';

const t = i18n.t;

let listing = Promise.resolve();
// Only once something has been changed or opened.
let documents;

// Only what came this way ends with the session.
async function withDocuments(importing) {
  const [holder, held] = await Promise.all([importing, import('./heldDocuments.js')]);
  documents = held;
  return holder;
}

/** Before anything that changes a collection is loaded. */
export const loadSaving = () => withDocuments(import('./collectionSaving.js'));

/** Before anything that changes a trip is loaded. */
export const loadTripStore = () => withDocuments(import('./tripStore.js'));

async function readList() {
  const { answer } = await fetchCollections();
  // Signed out meanwhile: the next person at this browser sees none of them.
  if (!state.user) return;
  state.collectionsLoadFailed = answer === undefined;
  state.collectionsLoaded ||= answer !== undefined;
  if (answer) {
    // One deleted within the Undo window is gone for the rider, whatever the server still says.
    const pending = pendingKeys();
    const listed = answer.collections.filter(({ id }) => !pending.has(collectionKey(id)));
    // Two lists, so that nothing takes a trip for a collection. Of a kind this page does not know,
    // since BikeBuddy has moved on while it was open, it says nothing.
    state.collections = listed.filter(({ kind }) => kind === 'collection');
    state.trips = listed.filter(({ kind }) => kind === 'trip');
  }
  announce(COLLECTIONS_CHANGED);
}

async function sendKept({ kept, load }) {
  await kept.whenRead();
  // Signed out meanwhile, or nothing to send.
  if (!state.user || kept.ids().length === 0) return;
  const hold = await load();
  await Promise.all(kept.ids().map(hold));
}

const sendKeptChanges = () =>
  Promise.all([
    sendKept({
      kept: keptCollections,
      load: async () => (await loadSaving()).holdCollection,
    }),
    sendKept({ kept: keptTrips, load: async () => (await loadTripStore()).holdTrip }),
  ]);

/**
 * Reads the list into `state.collections` and `state.trips`, after a sign-in and for "Try again", and
 * sends what a page that went away had not saved. Reports a failure in `state.collectionsLoadFailed`,
 * never by rejecting.
 */
export async function loadCollections() {
  listing = readList();
  await listing;
  // Without a rider there is nobody whose changes these could be.
  if (state.user) await sendKeptChanges();
}

/** Resolves once the list has been read, or could not be. */
export const whenCollectionsListed = () => listing;

/** After a while without a network: sends what waited for it, and reads anew what is open. */
export const catchUp = async () => documents?.catchUp();

/** What this device alone has of trips: changes in another tab, and photos that wait for their ride. */
async function tripsOnlyHere() {
  try {
    const photos = await offlineStore.photos.of(riderId());
    const tripIds = [...(await keptTrips.inOtherTabs()), ...photos.map(({ tripId }) => tripId)];
    return tripIds.map(
      (id) => state.trips.find((trip) => trip.id === id)?.name ?? t('trip.heading'),
    );
  } catch (error) {
    console.warn(error); // then nothing was kept
    return [];
  }
}

/**
 * Asked before a sign-out: saves what is open, and asks the rider if that fails.
 *
 * @returns {Promise<boolean>} whether to sign out
 */
export async function mayDropCollection() {
  const unsaved = documents ? await documents.saveAll() : [];
  const names = [...new Set([...unsaved, ...(await tripsOnlyHere())])];
  if (names.length === 0) return true;
  return confirmDialog({
    title: t('collection.unsavedTitle'),
    message: t('planner.discardMessage', { name: names.join(', ') }),
    confirmLabel: t('nav.signOut'),
  });
}

/** The session is over: closes the collection or trip and empties both lists. Unsaved changes stay in this tab. */
export function forgetCollections() {
  documents?.stopSaving();
  state.collections = [];
  state.trips = [];
  state.collectionsLoaded = false;
  state.collectionsLoadFailed = false;
  state.openCollectionId = '';
  state.openDayId = '';
  state.todayOpen = false;
  announce(COLLECTIONS_CHANGED);
}

/** For the next person at this browser, no unsaved change stays. */
export function dropUnsavedCollection() {
  documents?.stopSaving();
  forgetKeptChanges();
}
