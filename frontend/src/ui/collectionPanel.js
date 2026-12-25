// An open collection: its panel in the place of the list, its tours in their colours on the map.
import { collectionRides } from '../lib/collections.js';
import { routePointSets } from '../lib/routes.js';
import { state } from './state.js';
import { COLLECTIONS_CHANGED, TOUR_CLOSED, whenAnnounced } from './events.js';
import { hideElement, showElement } from './dom.js';
import * as dom from './collectionDom.js';
import { hideLines, selectLine, showLines } from './lineSelection.js';
import { redrawSelectedToursInPlace } from './routes.js';
import { pushLayer, releaseLayer, syncUrl } from './router.js';

// As GET /collections/{id} answers it.
const NOTHING = {
  collection: { order: 'date', tourIds: [] },
  tours: [],
  highlights: { chosen: [], suggested: [] },
};
let shown = NOTHING;

const rides = () => collectionRides(shown);

// The points are the map's own; the collection answers its tours without them.
const partsOf = (tourId) => routePointSets(state.tours.filter(({ id }) => id === tourId));

function drawRides() {
  if (!state.openCollectionId) return;
  showLines({
    lines: rides().map(({ tour, number, colour, dashed }) => ({
      id: tour.id,
      parts: partsOf(tour.id),
      colour,
      dashed,
      number,
      label: tour.name,
    })),
    onSelect: (tourId) => selectLine(tourId),
    onMenu: () => {},
  });
}

function closeCollectionPanel() {
  hideElement(dom.collectionPanel);
  releaseLayer(closeCollectionPanel);
  state.openCollectionId = '';
  shown = NOTHING;
  syncUrl();
  hideLines();
  redrawSelectedToursInPlace();
}

async function shareCollection() {
  const { openShareDialog } = await import('./shareDialog.js');
  await openShareDialog({
    title: shown.collection.name,
    rides: rides(),
    photos: [...shown.highlights.chosen, ...shown.highlights.suggested],
  });
}

async function chooseHighlights() {
  const { openHighlightPicker } = await import('./highlightPicker.js');
  openHighlightPicker({ ...shown, change: () => false });
}

/** Opens it over the list, with one Back step. @param {string} collectionId */
export async function openCollectionPanel(collectionId) {
  state.openCollectionId = collectionId;
  showElement(dom.collectionPanel);
  pushLayer(closeCollectionPanel);
  dom.collectionTitle.focus();
  drawRides();
}

whenAnnounced(TOUR_CLOSED, drawRides);
// The session has ended, and with it the collection.
whenAnnounced(COLLECTIONS_CHANGED, () => {
  if (!state.openCollectionId) hideElement(dom.collectionPanel);
});
dom.closeCollectionButton.addEventListener('click', closeCollectionPanel);
dom.shareCollectionButton.addEventListener('click', shareCollection);
dom.chooseHighlightsButton.addEventListener('click', chooseHighlights);
