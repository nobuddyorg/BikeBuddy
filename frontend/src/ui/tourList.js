import * as i18n from './i18n.js';
import { formatCount, formatDate, formatDistance } from '../lib/format.js';
import { tourListView } from '../lib/tours.js';
import { state } from './state.js';
import { offline } from './offlineState.js';
import { listFollowsMap, mapBoundsPlain } from './map.js';
import { selectTour, closeDetailPanel } from './tourPanel.js';
import { deleteTourById } from './tourRemoval.js';
import { enterSelectMode, isSelecting, toggleTourSelection } from './selectMode.js';
import { createListRow, createNoMatchRow, showRows } from './listRow.js';
import {
  hideElement,
  setVisible,
  tourList,
  tourCountBadge,
  toursFailedMark,
  tourPager,
  tourPagerLabel,
  tourPagerPreviousButton,
  tourPagerNextButton,
} from './dom.js';

const t = i18n.t;

function rowMeta(tour) {
  const locale = i18n.intlLocale();
  return t('sidebar.tourItemMeta', {
    date: formatDate(tour.createdAt, locale),
    distance: formatDistance(tour.distance, locale),
  });
}

function openOrClose(tourId) {
  if (state.selectedTourId === tourId) closeDetailPanel();
  else selectTour(tourId);
}

function tourRow(tour) {
  const { id } = tour;
  return createListRow({
    item: { id, name: tour.name || '', meta: rowMeta(tour) },
    status: {
      active: id === state.selectedTourId,
      selecting: isSelecting('done'),
      checked: state.selectedIds.has(id),
    },
    actions: {
      onOpen: () => openOrClose(id),
      onToggle: () => toggleTourSelection(id),
      onHold: () => {
        enterSelectMode();
        toggleTourSelection(id);
      },
      onDelete: () => deleteTourById(id),
    },
  });
}

export function renderTourList({ signedIn, loading, failed, hasTours }) {
  setVisible(tourCountBadge, !loading && !failed);
  setVisible(toursFailedMark, failed && !offline.since());
  if (!hasTours) {
    showRows(tourList, []);
    tourCountBadge.textContent = formatCount(
      signedIn && !loading ? state.tours.length : 0,
      i18n.intlLocale(),
    );
    hideElement(tourPager);
    return;
  }

  const view = tourListView({
    tours: state.tours,
    sort: state.sort,
    leftOut: state.leftOut,
    locale: i18n.intlLocale(),
    page: state.page,
    inViewBounds: listFollowsMap() ? mapBoundsPlain() : undefined,
  });
  tourCountBadge.textContent = view.filtered
    ? t('sidebar.filteredCount', { count: view.visibleCount, total: view.totalCount })
    : formatCount(view.totalCount, i18n.intlLocale());
  if (view.visibleCount === 0) {
    showRows(tourList, [createNoMatchRow()]);
    hideElement(tourPager);
    return;
  }

  const { items, page, totalPages } = view;
  state.page = page;
  showRows(tourList, items.map(tourRow));

  setVisible(tourPager, totalPages > 1);
  tourPagerLabel.textContent = t('sidebar.pagerLabel', { page, totalPages });
  tourPagerPreviousButton.disabled = page <= 1;
  tourPagerNextButton.disabled = page >= totalPages;
}
