// The group on top of the ridden tab, and every way into a collection.
import { state } from './state.js';
import { COLLECTIONS_CHANGED, whenAnnounced } from './events.js';
import { selectModeButton } from './dom.js';
import * as dom from './collectionDom.js';
import { renderCollections, showAllRows } from './collectionRows.js';
import { loadCollections, loadSaving, whenCollectionsListed } from './collectionData.js';
import { renderSelectedToursRoutes } from './routes.js';
import { isMobileLayout } from './map.js';
import { exitSelectMode } from './selectMode.js';
import { closeDetailPanel } from './tourPanel.js';
import { syncUrl } from './router.js';

function leaveLink() {
  state.openCollectionId = '';
  syncUrl();
  if (!isMobileLayout()) renderSelectedToursRoutes();
}

/** Opens it from its row, from a tour that is in it, or from a link; an unknown one leaves the URL. */
export async function openCollection(collectionId) {
  const { selectedTourId } = state;
  // At once, or the tours would be drawn on the map meanwhile.
  state.openCollectionId = collectionId;
  await whenCollectionsListed();
  const isKnown =
    state.collectionsLoadFailed || state.collections.some(({ id }) => id === collectionId);
  if (isKnown) await loadSaving();
  const { openCollectionPanel } = isKnown ? await import('./collectionPanel.js') : {};
  // Signed out, or on to another collection.
  if (state.openCollectionId !== collectionId) return;
  // On to a tour or the planner, which are not to be closed again.
  const hasMovedOn = state.planning || state.selectedTourId !== selectedTourId;
  if (!isKnown || hasMovedOn) {
    leaveLink();
    return;
  }
  if (selectedTourId) closeDetailPanel();
  await openCollectionPanel(collectionId);
}

async function openPicker(choice) {
  await loadSaving();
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
  whenAnnounced(COLLECTIONS_CHANGED, renderCollections);
  dom.collectionList.addEventListener('click', openPressed);
  dom.tourCollections.addEventListener('click', openPressed);
  dom.showAllCollectionsButton.addEventListener('click', showAllRows);
  dom.retryCollectionsButton.addEventListener('click', loadCollections);
  dom.newCollectionButton.addEventListener('click', startCollection);
  dom.collectSelectedButton.addEventListener('click', collectSelected);
  dom.collectTourButton.addEventListener('click', collectTour);
}
