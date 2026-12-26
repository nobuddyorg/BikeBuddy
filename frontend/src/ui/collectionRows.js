// The rows of the group on top of the ridden tab.
import { searchCollections } from '../lib/collectionSummaries.js';
import { formatDistance } from '../lib/format.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import { doneTab, setVisible } from './dom.js';
import * as dom from './collectionDom.js';
import { createSummaryList } from './summaryList.js';

const t = i18n.t;

const rows = createSummaryList({
  group: dom.collectionGroup,
  list: dom.collectionList,
  showAllButton: dom.showAllCollectionsButton,
});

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

export function renderCollectionRows() {
  setVisible(dom.collectionsLoadError, state.collectionsLoadFailed);
  rows.show(
    searchCollections(state.collections, state.search).map((collection) => ({
      id: collection.id,
      name: collection.name,
      meta: metaOf(collection),
      coverUrl: collection.coverUrl,
      tourCount: collection.tourIds.length,
    })),
  );
}

/** The row, else the first one, else the tab above them. */
export function focusCollectionRow(collectionId) {
  if (!rows.focusRow(collectionId)) doneTab.focus({ preventScroll: true });
}
