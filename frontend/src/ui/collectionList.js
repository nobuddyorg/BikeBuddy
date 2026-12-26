// The groups of collections and trips on top of the lists, and every way into one of them.
import { state } from './state.js';
import { COLLECTIONS_CHANGED, TRIP_WANTED, whenAnnounced } from './events.js';
import { selectModeButton } from './dom.js';
import * as dom from './collectionDom.js';
import {
  loadCollections,
  loadSaving,
  loadTripStore,
  whenCollectionsListed,
} from './collectionData.js';
import { fetchCollection } from './collectionRequests.js';
import { renderSelectedToursRoutes } from './routes.js';
import { isMobileLayout } from './map.js';
import { exitSelectMode } from './selectMode.js';
import { closeDetailPanel } from './tourPanel.js';
import { syncUrl } from './router.js';
import { lazily, openOnTap } from './screens.js';

// Rides that wait longer than this for the group above them are shown without it.
const LONGEST_WAIT_MS = 1000;

let drawing = Promise.resolve();

async function loadCollectionList() {
  const [rows, ofTour, { loadStyles }] = await Promise.all([
    import('./collectionRows.js'),
    import('./collectionsOfTour.js'),
    import('./styles.js'),
  ]);
  await loadStyles('collection');
  return () => {
    rows.renderCollectionRows();
    ofTour.renderCollectionsOfTour();
  };
}

async function loadTripList() {
  const [{ renderTripRows }, { loadStyles }] = await Promise.all([
    import('./tripRows.js'),
    import('./styles.js'),
  ]);
  await Promise.all([loadStyles('collection'), loadStyles('trip')]);
  return renderTripRows;
}

/** What draws a list loads with the first row, so an account without one never fetches it. */
function drawnWhenNeeded({ rows, load }) {
  let draw;
  return async () => {
    if (!draw && rows().length === 0 && !state.collectionsLoadFailed) return;
    draw ??= await load();
    draw();
  };
}

const drawCollections = drawnWhenNeeded({
  rows: () => state.collections,
  load: loadCollectionList,
});
const drawTrips = drawnWhenNeeded({ rows: () => state.trips, load: loadTripList });

/** The groups of both tabs, and which collections the open tour is in. */
export const renderCollections = () => Promise.all([drawCollections(), drawTrips()]);

async function whenDrawn() {
  await whenCollectionsListed();
  await Promise.allSettled([drawing]);
}

/** Resolves once the group is there or not needed, so that it does not push a ride from under a finger. */
export const whenCollectionsShown = () =>
  Promise.race([whenDrawn(), new Promise((resolve) => setTimeout(resolve, LONGEST_WAIT_MS))]);

async function loadScreens(screens, store) {
  const [{ loadStyles }] = await Promise.all([import('./styles.js'), store()]);
  await Promise.all(screens.map(loadStyles));
}

/** Opens the panel of a collection. */
async function loadCollectionPanel() {
  await loadScreens(['collection'], loadSaving);
  const { openCollectionPanel } = await import('./collectionPanel.js');
  return openCollectionPanel;
}

/** Opens the panel of a trip. */
async function loadTripPanel() {
  await loadScreens(['collection', 'trip'], loadTripStore);
  const { openTripPanel } = await import('./tripPanel.js');
  return openTripPanel;
}

const PANELS = { collection: loadCollectionPanel, trip: loadTripPanel };

/** 'collection' or 'trip', '' for one there is not. */
async function kindOf(id) {
  const listed = [...state.collections, ...state.trips].find((one) => one.id === id);
  if (listed || !state.collectionsLoadFailed) return listed?.kind ?? '';
  const { answer } = await fetchCollection(id);
  // The panel of a collection says why nothing can be read, and tries again.
  return answer?.collection.kind ?? 'collection';
}

function leaveLink() {
  state.openCollectionId = '';
  state.openDayId = '';
  state.todayOpen = false;
  syncUrl();
  if (!isMobileLayout()) renderSelectedToursRoutes();
}

async function loadPanel(collectionId) {
  try {
    const load = PANELS[await kindOf(collectionId)];
    return load && (await load());
  } catch (error) {
    // The map waits for a panel that does not come.
    if (state.openCollectionId === collectionId) leaveLink();
    throw error;
  }
}

/**
 * Opens a collection or a trip from its row, from a tour that is in it, or from a link; an unknown one
 * leaves the URL.
 *
 * @param {string} collectionId
 * @param {{ dayId?: string, today?: boolean }} [selected] a day of the trip, or Today
 */
export async function openCollection(collectionId, { dayId = '', today = false } = {}) {
  const { selectedTourId } = state;
  state.awaitedScreen = { name: '' };
  // At once, or the tours would be drawn on the map meanwhile.
  state.openCollectionId = collectionId;
  state.openDayId = dayId;
  state.todayOpen = today;
  await whenCollectionsListed();
  const openPanel = await loadPanel(collectionId);
  // Signed out, or on to another collection.
  if (state.openCollectionId !== collectionId) return;
  // On to a tour or the planner, which are not to be closed again.
  const isPlannerNext = state.planning || state.awaitedScreen.name === 'planner';
  const hasMovedOn = isPlannerNext || state.selectedTourId !== selectedTourId;
  if (!openPanel || hasMovedOn) {
    leaveLink();
    return;
  }
  if (selectedTourId) closeDetailPanel();
  await openPanel(collectionId);
}

/** Opens the one in `state.openCollectionId`, as after a failure. */
const reopen = () => openCollection(state.openCollectionId);

async function openPicker(choice) {
  await loadScreens(['collection'], loadSaving);
  const { openCollectionPicker } = await import('./collectionPicker.js');
  openCollectionPicker(choice);
}

const startCollection = () => openPicker({ tourIds: [], onCreated: openCollection });

const collectTour = () => openPicker({ tourIds: [state.selectedTourId] });

const collectSelected = () =>
  openPicker({
    tourIds: [...state.selectedIds],
    onCreated: (collectionId) => {
      // First, so that the map stays the collection's.
      openCollection(collectionId);
      exitSelectMode();
    },
    onAdded: () => {
      exitSelectMode();
      // The bar with the button that opened it is gone.
      selectModeButton.focus({ preventScroll: true });
    },
  });

const loadTripFromPlans = lazily(async () => {
  await loadScreens(['collection', 'trip'], loadTripStore);
  return import('./tripFromPlans.js');
});

const tripFromSelected = () =>
  openOnTap({
    name: 'tripFromPlans',
    load: loadTripFromPlans,
    open: ({ openTripFromPlans }) => openTripFromPlans({ planIds: [...state.selectedPlanIds] }),
  });

const loadNewTrip = lazily(async () => {
  await loadScreens(['collection', 'trip'], loadTripStore);
  return import('./newTrip.js');
});

const startTrip = () =>
  openOnTap({ name: 'newTrip', load: loadNewTrip, open: ({ openNewTrip }) => openNewTrip() });

function openPressed({ target }) {
  const { collectionId } = target.closest('[data-collection-id]')?.dataset ?? {};
  if (collectionId) openCollection(collectionId);
}

export function setupCollections() {
  whenAnnounced(COLLECTIONS_CHANGED, () => {
    drawing = renderCollections();
  });
  whenAnnounced(TRIP_WANTED, reopen);
  dom.collectionList.addEventListener('click', openPressed);
  dom.tourCollections.addEventListener('click', openPressed);
  dom.tripList.addEventListener('click', openPressed);
  dom.pastTripList.addEventListener('click', openPressed);
  dom.retryCollectionButton.addEventListener('click', reopen);
  dom.retryCollectionsButton.addEventListener('click', loadCollections);
  dom.newCollectionButton.addEventListener('click', startCollection);
  dom.newTripButton.addEventListener('click', startTrip);
  dom.tripFromSelectedButton.addEventListener('click', tripFromSelected);
  dom.collectSelectedButton.addEventListener('click', collectSelected);
  dom.collectTourButton.addEventListener('click', collectTour);
}
