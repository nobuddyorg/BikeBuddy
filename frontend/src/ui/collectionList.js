// The group on top of the ridden tab, and every way into a collection.
import { state } from './state.js';
import { COLLECTIONS_CHANGED, whenAnnounced } from './events.js';
import { setVisible } from './dom.js';
import {
  collectSelectedButton,
  collectTourButton,
  collectionGroup,
  collectionsLoadError,
  newCollectionButton,
  retryCollectionsButton,
} from './collectionDom.js';
import { loadCollections } from './collectionData.js';
import { syncUrl } from './router.js';

function renderCollections() {
  setVisible(collectionGroup, state.collections.length > 0);
  setVisible(collectionsLoadError, state.collectionsLoadFailed);
}

/** Opens it from its row, from a tour that is in it, or from a link; an unknown one leaves the URL. */
export async function openCollection(collectionId) {
  if (!state.collections.some(({ id }) => id === collectionId)) {
    syncUrl();
    return;
  }
  const { openCollectionPanel } = await import('./collectionPanel.js');
  await openCollectionPanel(collectionId);
}

async function addToCollection(tourIds) {
  const { openCollectionPicker } = await import('./collectionPicker.js');
  openCollectionPicker({ tourIds });
}

export function setupCollections() {
  whenAnnounced(COLLECTIONS_CHANGED, renderCollections);
  retryCollectionsButton.addEventListener('click', loadCollections);
  newCollectionButton.addEventListener('click', () => addToCollection([]));
  collectSelectedButton.addEventListener('click', () => addToCollection([...state.selectedIds]));
  collectTourButton.addEventListener('click', () => addToCollection([state.selectedTourId]));
}
