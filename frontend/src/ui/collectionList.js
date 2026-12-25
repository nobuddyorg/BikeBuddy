// The group on top of the ridden tab, and every way into a collection.
import { state } from './state.js';
import { COLLECTIONS_CHANGED, whenAnnounced } from './events.js';
import { selectModeButton } from './dom.js';
import * as dom from './collectionDom.js';
import { loadCollections, loadSaving, whenCollectionsListed } from './collectionData.js';
import { renderSelectedToursRoutes } from './routes.js';
import { isMobileLayout } from './map.js';
import { exitSelectMode } from './selectMode.js';
import { closeDetailPanel } from './tourPanel.js';
import { syncUrl } from './router.js';

// Rides that wait longer than this for the group above them are shown without it.
const LONGEST_WAIT_MS = 1000;

let list;
let drawing = Promise.resolve();

async function loadList() {
  const [rows, ofTour, { loadStyles }] = await Promise.all([
    import('./collectionRows.js'),
    import('./collectionsOfTour.js'),
    import('./styles.js'),
  ]);
  await loadStyles('collection');
  return { ...rows, ...ofTour };
}

/**
 * The rows of the group, and which collections the open tour is in. What draws them loads with the
 * first collection, so an account without one never fetches it.
 */
export async function renderCollections() {
  const nothingToShow = state.collections.length === 0 && !state.collectionsLoadFailed;
  if (!list && nothingToShow) return;
  list ??= await loadList();
  list.renderCollectionRows();
  list.renderCollectionsOfTour();
}

async function whenDrawn() {
  await whenCollectionsListed();
  await Promise.allSettled([drawing]);
}

/** Resolves once the group is there or not needed, so that it does not push a ride from under a finger. */
export const whenCollectionsShown = () =>
  Promise.race([whenDrawn(), new Promise((resolve) => setTimeout(resolve, LONGEST_WAIT_MS))]);

async function loadScreens() {
  const [{ loadStyles }] = await Promise.all([import('./styles.js'), loadSaving()]);
  await loadStyles('collection');
}

function leaveLink() {
  state.openCollectionId = '';
  syncUrl();
  if (!isMobileLayout()) renderSelectedToursRoutes();
}

async function loadPanel(collectionId) {
  try {
    await loadScreens();
    return await import('./collectionPanel.js');
  } catch (error) {
    // The map waits for a panel that does not come.
    if (state.openCollectionId === collectionId) leaveLink();
    throw error;
  }
}

/** Opens it from its row, from a tour that is in it, or from a link; an unknown one leaves the URL. */
export async function openCollection(collectionId) {
  const { selectedTourId } = state;
  state.awaitedScreen = { name: '' };
  // At once, or the tours would be drawn on the map meanwhile.
  state.openCollectionId = collectionId;
  await whenCollectionsListed();
  const isKnown =
    state.collectionsLoadFailed || state.collections.some(({ id }) => id === collectionId);
  const { openCollectionPanel } = isKnown ? await loadPanel(collectionId) : {};
  // Signed out, or on to another collection.
  if (state.openCollectionId !== collectionId) return;
  // On to a tour or the planner, which are not to be closed again.
  const isPlannerNext = state.planning || state.awaitedScreen.name === 'planner';
  const hasMovedOn = isPlannerNext || state.selectedTourId !== selectedTourId;
  if (!isKnown || hasMovedOn) {
    leaveLink();
    return;
  }
  if (selectedTourId) closeDetailPanel();
  await openCollectionPanel(collectionId);
}

async function openPicker(choice) {
  await loadScreens();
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

function openPressed({ target }) {
  const { collectionId } = target.closest('[data-collection-id]')?.dataset ?? {};
  if (collectionId) openCollection(collectionId);
}

export function setupCollections() {
  whenAnnounced(COLLECTIONS_CHANGED, () => {
    drawing = renderCollections();
  });
  dom.collectionList.addEventListener('click', openPressed);
  dom.tourCollections.addEventListener('click', openPressed);
  dom.showAllCollectionsButton.addEventListener('click', () => list.showAllRows());
  dom.retryCollectionsButton.addEventListener('click', loadCollections);
  dom.newCollectionButton.addEventListener('click', startCollection);
  dom.collectSelectedButton.addEventListener('click', collectSelected);
  dom.collectTourButton.addEventListener('click', collectTour);
}
