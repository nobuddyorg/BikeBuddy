// The rows of the group on top of the ridden tab.
import { searchCollections } from '../lib/collectionSummaries.js';
import { formatDistance } from '../lib/format.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import { createTextSpan, doneTab, setVisible } from './dom.js';
import * as dom from './collectionDom.js';
import { createThumb } from './collectionThumb.js';

const t = i18n.t;

const FEW = 3;

let showsAll = false;
// What the rows were built from: a map that moves renders the sidebar, and their covers would flicker.
let builtFrom = '';

// Counted among the rider's tours: one that is deleted is out of it at once.
function metaOf({ tourIds }) {
  const count = t('collection.tourCount', { count: tourIds.length });
  if (state.loadingTours || state.toursLoadFailed) return count;
  const tours = state.tours.filter(({ id }) => tourIds.includes(id));
  if (tours.length === 0) return t('collection.tourCount', { count: 0 });
  const kilometres = tours.reduce((sum, { distance }) => sum + (distance ?? 0), 0);
  return [
    t('collection.tourCount', { count: tours.length }),
    formatDistance(kilometres, i18n.intlLocale()),
  ].join(' · ');
}

function createRow({ id, name, meta, coverUrl, tourCount }) {
  const text = document.createElement('span');
  text.className = 'collection-row-text';
  // The space keeps the two apart in the button's name.
  text.append(
    createTextSpan('collection-row-name', name),
    ' ',
    createTextSpan('collection-row-meta', meta),
  );
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'collection-row';
  button.dataset.testid = 'collection-row';
  button.dataset.collectionId = id;
  button.append(createThumb({ coverUrl, tourCount }), text);
  const item = document.createElement('li');
  item.append(button);
  return item;
}

function showRows(rows) {
  const key = JSON.stringify(rows);
  if (key === builtFrom) return;
  builtFrom = key;
  const focusedId = dom.collectionList.contains(document.activeElement)
    ? document.activeElement.dataset.collectionId
    : '';
  dom.collectionList.replaceChildren(...rows.map(createRow));
  if (focusedId) focusCollectionRow(focusedId);
}

export function renderCollectionRows() {
  const found = searchCollections(state.collections, state.search);
  // A button in the place of a single row would hide it for nothing.
  const shown = showsAll || found.length === FEW + 1 ? found : found.slice(0, FEW);
  setVisible(dom.collectionGroup, found.length > 0);
  setVisible(dom.collectionsLoadError, state.collectionsLoadFailed);
  setVisible(dom.showAllCollectionsButton, shown.length < found.length);
  dom.showAllCollectionsButton.textContent = t('collection.showAll', { count: found.length });
  showRows(
    shown.map((collection) => ({
      id: collection.id,
      name: collection.name,
      meta: metaOf(collection),
      coverUrl: collection.coverUrl,
      tourCount: collection.tourIds.length,
    })),
  );
}

const rowButtons = () => [...dom.collectionList.querySelectorAll('.collection-row')];

/** The row, else the first one, else the tab above them. */
export function focusCollectionRow(collectionId) {
  const rows = rowButtons();
  const row = rows.find(({ dataset }) => dataset.collectionId === collectionId) ?? rows[0];
  (row ?? doneTab).focus({ preventScroll: true });
}

export function showAllRows() {
  showsAll = true;
  renderCollectionRows();
  rowButtons()[FEW]?.focus({ preventScroll: true });
}
