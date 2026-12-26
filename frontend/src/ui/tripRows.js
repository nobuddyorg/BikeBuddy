// The groups of trips on top of both tabs: those ahead with the plans, those that are over with the
// rides.
import { searchCollections } from '../lib/collectionSummaries.js';
import { formatTripDates, tripsByTime } from '../lib/tripSummaries.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import { doneTab, plannedTab, setVisible } from './dom.js';
import { pastTripList, tripList } from './collectionDom.js';
import * as dom from './tripDom.js';
import { loadCollections } from './collectionData.js';
import { localToday } from './localToday.js';
import { createSummaryList } from './summaryList.js';

const t = i18n.t;

const groups = {
  planned: createSummaryList({
    group: dom.tripGroup,
    list: tripList,
    showAllButton: dom.showAllTripsButton,
  }),
  done: createSummaryList({
    group: dom.pastTripGroup,
    list: pastTripList,
    showAllButton: dom.showAllPastTripsButton,
  }),
};

const rowOf = (trip) => {
  const dates = trip.startDate && formatTripDates(trip, i18n.intlLocale());
  const days = t('collection.days', { count: trip.dayCount });
  return {
    id: trip.id,
    name: trip.name,
    meta: [dates, days].filter(Boolean).join(' · '),
    tourCount: trip.dayCount,
  };
};

export function renderTripRows() {
  const found = searchCollections(state.trips, state.search);
  const { ahead, over } = tripsByTime(found, { today: localToday() });
  groups.planned.show(ahead.map(rowOf));
  groups.done.show(over.map(rowOf));
  setVisible(dom.tripsLoadError, state.collectionsLoadFailed);
}

/** The row, else the first one of the open tab, else that tab. @param {string} tripId */
export function focusTripRow(tripId) {
  if (groups[state.sidebarTab].focusRow(tripId)) return;
  (state.sidebarTab === 'planned' ? plannedTab : doneTab).focus({ preventScroll: true });
}

dom.retryTripsButton.addEventListener('click', loadCollections);
