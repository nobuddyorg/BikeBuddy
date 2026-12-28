import * as i18n from './i18n.js';
import { formatCount, formatDate, formatDistance } from '../lib/format.js';
import { tourListView, toursOutsideTrips } from '../lib/tours.js';
import { state } from './state.js';
import { offline } from './offlineState.js';
import { listFollowsMap, mapBoundsPlain } from './map.js';
import { selectTour, closeDetailPanel } from './tourPanel.js';
import { deleteTourById } from './tourRemoval.js';
import { enterSelectMode, isSelecting, tickRow } from './selectMode.js';
import { listRow, NO_MATCH_ROW, showRows } from './listRow.js';
import {
  setVisible,
  tourList,
  tourCountBadge,
  toursFailedMark,
  toursOfTripsButton,
} from './dom.js';
import { focusPlace, openPlace } from './places.js';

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
  return listRow({
    item: { id, name: tour.name || '', meta: rowMeta(tour) },
    status: {
      active: id === state.selectedTourId,
      selecting: isSelecting('done'),
      checked: state.selectedIds.has(id),
    },
    actions: {
      isSelecting: () => isSelecting('done'),
      onOpen: () => openOrClose(id),
      onToggle: ({ isRun }) => tickRow({ id, isRun }),
      onHold: () => {
        enterSelectMode();
        tickRow({ id });
      },
      onDelete: () => deleteTourById(id),
    },
  });
}

export function renderTourList({ signedIn, loading, failed, hasTours }) {
  setVisible(tourCountBadge, !loading && !failed);
  setVisible(toursFailedMark, failed && !offline.since());
  const { own, inTripsCount } = toursOutsideTrips(state.tours, state.trips);
  toursOfTripsButton.textContent = t('tours.ofTrips', { count: inTripsCount });
  setVisible(toursOfTripsButton, hasTours && inTripsCount > 0);
  if (!hasTours) {
    showRows(tourList, []);
    tourCountBadge.textContent = formatCount(
      signedIn && !loading ? state.tours.length : 0,
      i18n.intlLocale(),
    );
    return;
  }

  const { items, totalCount, filtered } = tourListView({
    tours: own,
    sort: state.sort,
    leftOut: state.leftOut,
    locale: i18n.intlLocale(),
    inViewBounds: listFollowsMap() ? mapBoundsPlain() : undefined,
  });
  tourCountBadge.textContent = filtered
    ? t('sidebar.filteredCount', { count: items.length, total: totalCount })
    : formatCount(totalCount, i18n.intlLocale());
  const isWithoutMatch = items.length === 0 && own.length > 0;
  showRows(tourList, isWithoutMatch ? [NO_MATCH_ROW] : items.map(tourRow));
}

toursOfTripsButton.addEventListener('click', () => {
  state.cardFilter = 'trip';
  openPlace('collections');
  focusPlace();
});
