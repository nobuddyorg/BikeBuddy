// Every way to the collections and trips: their page, one of them, and a new one.
import { isYear } from '../lib/url.js';
import { state } from './state.js';
import {
  COLLECTIONS_CHANGED,
  LISTS_REDRAWN,
  OFFLINE_CHANGED,
  PLACE_CHANGED,
  PROFILE_LOADED,
  TRIP_WANTED,
  whenAnnounced,
} from './events.js';
import { selectModeButton } from './dom.js';
import * as dom from './collectionDom.js';
import { loadSaving, loadTripStore, whenCollectionsListed } from './collectionData.js';
import { fetchCollection } from './collectionRequests.js';
import { renderSelectedToursRoutes } from './routes.js';
import { isMapShown } from './map.js';
import { exitSelectMode } from './selectMode.js';
import { closeDetailPanel } from './tourPanel.js';
import { syncUrl } from './router.js';
import { lazily, openOnTap } from './screens.js';

let openPlan;
// The one whose panel still loads.
let opening = '';

// What a card says comes from all lists, which are redrawn once they have loaded, too.
const PAGE_CHANGES = [LISTS_REDRAWN, OFFLINE_CHANGED, PLACE_CHANGED, PROFILE_LOADED];

// The cards are painted by then.
const PRELOAD_DELAY_MS = 300;

const loadPage = lazily(async () => {
  const { loadStyles } = await import('./styles.js');
  await loadStyles('collections');
  return import('./collectionsPage.js');
});

/** Loads with the first look at the page, and from then on follows what it shows. */
async function renderPage() {
  if (state.place !== 'collections') return;
  const { renderCollectionsPage } = await loadPage();
  renderCollectionsPage();
  preloadPanels();
}

const loadOfTour = lazily(async () => {
  const { loadStyles } = await import('./styles.js');
  await loadStyles('collection');
  return import('./collectionsOfTour.js');
});

let isOfTourNeeded = false;

/** Which collections the open tour is in; without one, nothing is loaded to say so. */
export async function renderCollectionsOfTour() {
  isOfTourNeeded ||= Boolean(state.selectedTourId) && state.collections.length > 0;
  if (!isOfTourNeeded) return;
  const { renderNamesOfTour } = await loadOfTour();
  renderNamesOfTour();
}

async function loadScreens(screens, store) {
  const [{ loadStyles }] = await Promise.all([import('./styles.js'), store()]);
  await Promise.all(screens.map(loadStyles));
}

/** Opens the panel of a collection. */
async function loadCollectionPanel() {
  await loadScreens(['collection', 'lookBack'], loadSaving);
  const { openCollectionPanel } = await import('./collectionPanel.js');
  return openCollectionPanel;
}

/** Opens the panel of a trip. */
async function loadTripPanel() {
  await loadScreens(['collection', 'trip'], loadTripStore);
  const { openTripPanel } = await import('./tripPanel.js');
  return openTripPanel;
}

/** Opens the panel of a year. */
async function loadYearPanel() {
  await loadScreens(['collection', 'lookBack', 'year'], () => {});
  const { openYearPanel } = await import('./yearPage.js');
  return openYearPanel;
}

/** 'collection', 'trip' or 'year', '' for one there is not. */
async function kindOf(id) {
  if (isYear(id)) return 'year';
  const listed = [...state.collections, ...state.trips].find((one) => one.id === id);
  if (listed || !state.collectionsLoadFailed) return listed?.kind ?? '';
  const { answer } = await fetchCollection(id);
  // The panel of a collection says why nothing can be read, and tries again.
  return answer?.collection.kind ?? 'collection';
}

const PANELS = { collection: loadCollectionPanel, trip: loadTripPanel, year: loadYearPanel };

const preloaded = new Set();

/** Once the cards are there: on a slow network the first tap would wait seconds for all the files of a panel. */
function preloadPanels() {
  for (const { kind } of [...state.trips, ...state.collections]) {
    if (preloaded.has(kind)) continue;
    preloaded.add(kind);
    // A tap tries again, and says so if that fails too.
    setTimeout(() => PANELS[kind]().catch((error) => console.warn(error)), PRELOAD_DELAY_MS);
  }
}

function leaveLink() {
  state.openCollectionId = '';
  state.openDayId = '';
  state.tripView = '';
  syncUrl();
  if (isMapShown()) renderSelectedToursRoutes();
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
 * @param {{ dayId?: string, view?: string }} [selected] a day of the trip, or one of its views (tripView.js)
 */
export async function openCollection(collectionId, { dayId = '', view = '' } = {}) {
  const { selectedTourId } = state;
  state.awaitedScreen = { name: '' };
  // At once, or the tours would be drawn on the map meanwhile.
  state.openCollectionId = collectionId;
  state.openDayId = dayId;
  state.tripView = view;
  opening = collectionId;
  await whenCollectionsListed();
  const openPanel = await loadPanel(collectionId);
  if (opening === collectionId) opening = '';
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
  await openPanel(collectionId, { openPlan });
}

/** On to another place, the rider no longer waits for it. */
function stopOpening() {
  if (opening !== '' && opening === state.openCollectionId) leaveLink();
}

/** Opens the one in `state.openCollectionId`, as after a failure. */
const reopen = () => openCollection(state.openCollectionId);

async function openPicker(choice) {
  await loadScreens(['collection'], loadSaving);
  const { openCollectionPicker } = await import('./collectionPicker.js');
  openCollectionPicker(choice);
}

const startCollection = () => openPicker({ onCreated: openCollection });

const collectTour = () => openPicker({ tourIds: [state.selectedTourId] });

const collectPlan = ({ currentTarget }) => openPicker({ planIds: [currentTarget.dataset.planId] });

const collectSelected = () =>
  openPicker({
    ...(state.sidebarTab === 'planned'
      ? { planIds: [...state.selectedPlanIds] }
      : { tourIds: [...state.selectedIds] }),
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

/** @param {{ openPlan: (planId: string) => Promise<void> }} planner which leads back here, so app.js hands it over */
export function setupCollections(planner) {
  ({ openPlan } = planner);
  whenAnnounced(COLLECTIONS_CHANGED, renderCollectionsOfTour);
  for (const change of PAGE_CHANGES) whenAnnounced(change, renderPage);
  whenAnnounced(PLACE_CHANGED, stopOpening);
  whenAnnounced(TRIP_WANTED, reopen);
  dom.collectionCards.addEventListener('click', openPressed);
  dom.archivedCards.addEventListener('click', openPressed);
  dom.yearCards.addEventListener('click', openPressed);
  dom.tourCollections.addEventListener('click', openPressed);
  dom.retryCollectionButton.addEventListener('click', reopen);
  for (const button of dom.newCollectionButtons) button.addEventListener('click', startCollection);
  dom.newTripButton.addEventListener('click', startTrip);
  dom.tripFromSelectedButton.addEventListener('click', tripFromSelected);
  dom.collectSelectedButton.addEventListener('click', collectSelected);
  dom.collectTourButton.addEventListener('click', collectTour);
  for (const button of [dom.collectPlanButton, dom.collectShownPlanButton])
    button.addEventListener('click', collectPlan);
}
