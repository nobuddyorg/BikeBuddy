// "In: Alps 2026" in the panel of a tour.
import * as i18n from './i18n.js';
import { state } from './state.js';
import { COLLECTIONS_CHANGED, whenAnnounced } from './events.js';
import { setVisible } from './dom.js';
import { tourCollections } from './collectionDom.js';

const PLACEHOLDER = '\u0000';

// A button, as a link's change of the hash would close the layers of the page.
function createButton({ id, name }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'link-button';
  button.dataset.collectionId = id;
  button.dataset.testid = 'collection-of-tour';
  button.textContent = name;
  return button;
}

/** Names the collections of the open tour; a press on one is collectionList.js's. */
export function renderCollectionsOfTour() {
  const collections = state.collections.filter(({ tourIds }) =>
    tourIds.includes(state.selectedTourId),
  );
  setVisible(tourCollections, collections.length > 0);
  const [before, after] = i18n.t('collection.partOf', { names: PLACEHOLDER }).split(PLACEHOLDER);
  const names = collections.flatMap((collection) => [createButton(collection), ', ']).slice(0, -1);
  tourCollections.replaceChildren(before, ...names, after);
}

whenAnnounced(COLLECTIONS_CHANGED, renderCollectionsOfTour);
