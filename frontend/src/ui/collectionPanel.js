// An open collection: its panel in the place of the list, its rides in their colours on the map.
import { undoRemoval } from '../lib/collectionUndo.js';
import { formatDistance } from '../lib/format.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import {
  announce,
  COLLECTIONS_CHANGED,
  TOUR_CLOSED,
  TOURS_CHANGED,
  TOURS_LOADED,
  whenAnnounced,
} from './events.js';
import { hideElement, setVisible, showElement } from './dom.js';
import * as dom from './collectionDom.js';
import { selectLine } from './lineSelection.js';
import { isMobileLayout, refreshMapSize } from './map.js';
import { collapseMap } from './mapExpand.js';
import { closeAllModals } from './modal.js';
import { redrawSelectedToursInPlace } from './routes.js';
import { openLayers, pushLayer, releaseLayer, syncUrl, whenHistorySettled } from './router.js';
import { selectTour } from './tourPanel.js';
import { scheduleUndoable } from './undoableAction.js';
import { writeAboutRide } from './collectionForms.js';
import { clearHead, renderHead, renderName } from './collectionHead.js';
import { renderHighlights } from './collectionHighlights.js';
import { clearRides, drawRides, forgetFit, showRides } from './collectionMap.js';
import { renderCollectionMenu, setupCollectionMenu } from './collectionMenu.js';
import { focusRide, focusRideAt, indexOfRide, markRide, renderRides } from './collectionRides.js';
import { focusCollectionRow } from './collectionRows.js';
import {
  changeCollection,
  dropCollection,
  heldCollection,
  holdCollection,
  viewOf,
  whenCollectionChanges,
} from './collectionSaving.js';
import { clearSaveStatus, renderSaveStatus } from './collectionSaveStatus.js';
import { summaryOf } from './collectionSummaries.js';
import * as menu from './collectionTourMenu.js';
import { toast } from './toast.js';

const t = i18n.t;

const NOT_FOUND = 404;

// Its id while the panel shows it; '' for none.
let shownId = '';
let selectedRideId = '';
// The ride whose own panel was opened last: closing that one leads back to its row.
let openedRideId = '';
let listScrolledTo = 0;

const view = () => viewOf(heldCollection(shownId));
const isLoaded = () => shownId !== '' && heldCollection(shownId) !== undefined;
const rideOf = (tourId) => view().rides.find(({ tour }) => tour.id === tourId);
const change = (operation) => changeCollection(shownId, operation);

function say(text) {
  dom.collectionStatus.textContent = text;
}

/** Marks a ride in the list and on the map; '' lets go. */
function selectRide(tourId) {
  selectedRideId = tourId;
  markRide(tourId);
  selectLine(tourId);
  if (!tourId) {
    say('');
    return;
  }
  const { number, tour } = rideOf(tourId);
  const distance = formatDistance(tour.distance, i18n.intlLocale());
  say(t('collection.tourSelected', { number, name: tour.name, distance }));
}

function openRide(tourId) {
  // The enlarged map hides the panel the tour opens in.
  collapseMap();
  selectRide(tourId);
  selectTour(tourId);
}

function moveRide({ from, to }) {
  const { collection, rides } = view();
  const tourIds = rides.map(({ tour }) => tour.id);
  if (from === to || !tourIds[to]) return;
  const { id: tourId, name } = rides[from].tour;
  if (collection.order === 'date') change({ kind: 'sortByHand', tourIds });
  change({ kind: 'moveRide', tourId, beforeId: tourIds.toSpliced(from, 1)[to] ?? '' });
  markRide(selectedRideId);
  if (menu.isTourMenuOpen(tourId)) menu.renderTourMenu({ index: to, count: tourIds.length });
  else focusRide(tourId);
  say(t('collection.moved', { name, number: to + 1 }));
}

const moveRideBy = (step) => (tourId) => {
  const from = indexOfRide(tourId);
  moveRide({ from, to: from + step });
};

function removeRide(tourId) {
  const collectionId = shownId;
  const { collection: before } = view();
  const index = indexOfRide(tourId);
  if (tourId === selectedRideId) selectRide('');
  change({ kind: 'removeRides', tourIds: [tourId] });
  focusRideAt(index);
  scheduleUndoable({
    message: t('collection.removed', { name: before.name }),
    commit: () => {},
    revert: () => {
      undoRemoval(before, [tourId]).forEach((operation) =>
        changeCollection(collectionId, operation),
      );
      if (shownId === collectionId) focusRide(tourId);
    },
  });
}

async function shareRides(rides, title) {
  const { chosen, suggested } = view().highlights;
  const tourIds = rides.map(({ tour }) => tour.id);
  const { openShareDialog } = await import('./shareDialog.js');
  await openShareDialog({
    title,
    rides,
    photos: [...chosen, ...suggested].filter(({ tourId }) => tourIds.includes(tourId)),
  });
}

const placeOf = (tourId) => ({ index: indexOfRide(tourId), count: view().rides.length });

function openMenu({ tourId, anchor, opener }) {
  menu.openTourMenu({ tour: rideOf(tourId).tour, place: placeOf(tourId), anchor, opener });
}

const buttonOf = (tourId, testId) =>
  dom.collectionTourList.querySelector(`[data-testid="${testId}"][data-tour-id="${tourId}"]`);

function toggleMenuAt(button) {
  const { tourId, testid } = button.dataset;
  if (menu.isTourMenuOpen(tourId)) {
    menu.closeTourMenu();
    return;
  }
  const opener = () => buttonOf(tourId, testid);
  openMenu({ tourId, anchor: button.getBoundingClientRect(), opener });
}

function pressRow({ target }) {
  const button = target.closest('button');
  if (!button) return;
  const { tourId, testid } = button.dataset;
  // Beside an open tour the list leads from one to the next.
  if (state.selectedTourId && testid === 'collection-tour') {
    if (tourId !== state.selectedTourId) openRide(tourId);
  } else if (testid === 'collection-tour' && tourId !== selectedRideId) {
    selectRide(tourId);
  } else {
    toggleMenuAt(button);
  }
}

const onMap = {
  onSelect: selectRide,
  onMenu: ({ id: tourId, x, y }) =>
    openMenu({
      tourId,
      anchor: { top: y, right: x, bottom: y },
      opener: () => buttonOf(tourId, 'collection-tour'),
    }),
};

// Drawn anew after a tour that was opened, the map no longer knows which ride is selected.
const shownOnMap = () => ({ rides: view().rides, selected: selectedRideId, ...onMap });

function render() {
  if (!isLoaded()) return;
  const shown = view();
  const { collection, rides } = shown;
  if (selectedRideId && !rides.some(({ tour }) => tour.id === selectedRideId)) selectedRideId = '';
  renderHead(shown);
  renderCollectionMenu(collection);
  setVisible(dom.collectionEmpty, rides.length === 0);
  setVisible(dom.collectionContent, rides.length > 0);
  renderHighlights({ collectionId: shownId, view: shown });
  renderRides({ rides, texts: collection.texts, onMove: moveRide });
  menu.closeTourMenuWithout(shown.tours.map(({ id }) => id));
  drawRides(shownOnMap());
  if (selectedRideId) markSelected();
  const { queue, mergeKey } = heldCollection(shownId);
  renderSaveStatus({ ...queue.status(), mergeKey });
}

// Rows drawn anew have lost the mark; the list stays where the rider scrolled it.
function markSelected() {
  if (dom.collectionTourList.querySelector('.selected')?.dataset.tourId === selectedRideId) return;
  markRide(selectedRideId);
}

function showLoading({ loading, failed }) {
  setVisible(dom.collectionLoading, loading);
  setVisible(dom.collectionLoadError, failed);
  setVisible(dom.collectionMenu, !loading && !failed);
  if (loading || failed) {
    hideElement(dom.collectionContent);
    hideElement(dom.collectionEmpty);
  }
}

async function load() {
  const collectionId = shownId;
  const known = isLoaded();
  showLoading({ loading: !known, failed: false });
  render();
  const { answer, status } = await holdCollection(collectionId);
  if (shownId !== collectionId) return;
  if (answer || known) {
    showLoading({ loading: false, failed: false });
    render();
    await showRides(shownOnMap());
  } else if (status === NOT_FOUND) {
    toast(t('errors.collectionNotFound'), { type: 'error' });
    dropCollection(collectionId);
  } else {
    showLoading({ loading: false, failed: true });
  }
}

function resetPanel() {
  menu.closeTourMenu();
  clearSaveStatus();
  clearHead();
  say('');
  forgetFit();
  selectedRideId = '';
  openedRideId = '';
}

function leavePanel() {
  resetPanel();
  heldCollection(shownId)?.queue.flush();
  shownId = '';
  hideElement(dom.collectionPanel);
  clearRides();
}

function closeCollectionPanel() {
  // Back after the end of the session.
  if (!shownId) return;
  const closedId = shownId;
  const { activeElement } = document;
  const hadFocus = activeElement === document.body || dom.collectionPanel.contains(activeElement);
  leavePanel();
  releaseLayer(closeCollectionPanel);
  state.openCollectionId = '';
  syncUrl();
  announce(TOURS_CHANGED);
  refreshMapSize();
  if (isMobileLayout()) window.scrollTo(0, listScrolledTo);
  else redrawSelectedToursInPlace();
  if (hadFocus) focusCollectionRow(closedId);
}

// The page is shorter while a tour is open, so Back would restore a wrong place after the focus on
// the row has found the right one.
async function keepBrowserFromScrolling() {
  await whenHistorySettled();
  if (shownId) history.scrollRestoration = 'manual';
}

/** Opens it over the list, with one Back step. @param {string} collectionId */
export async function openCollectionPanel(collectionId) {
  if (!shownId) listScrolledTo = window.scrollY;
  resetPanel();
  state.openCollectionId = collectionId;
  shownId = collectionId;
  // From a link, before or without the list.
  renderName(summaryOf(collectionId)?.name ?? t('collection.heading'));
  showElement(dom.collectionPanel);
  announce(TOURS_CHANGED);
  if (openLayers().includes(closeCollectionPanel)) syncUrl();
  else pushLayer(closeCollectionPanel);
  keepBrowserFromScrolling();
  dom.collectionTitle.focus({ preventScroll: true });
  if (isMobileLayout()) window.scrollTo(0, 0);
  dom.collectionPanel.scrollTop = 0;
  refreshMapSize();
  await load();
}

async function chooseHighlights() {
  const { openHighlightPicker } = await import('./highlightPicker.js');
  openHighlightPicker({ collectionId: shownId });
}

whenCollectionChanges((collectionId) => {
  if (collectionId !== shownId) return;
  if (isLoaded()) {
    render();
    return;
  }
  // Gone, and with it what a dialog is about.
  closeAllModals();
  closeCollectionPanel();
});
whenAnnounced(TOURS_CHANGED, () => {
  if (!shownId) return;
  if (state.selectedTourId) {
    openedRideId = state.selectedTourId;
    clearRides();
  }
  render();
});
whenAnnounced(TOURS_LOADED, () => {
  if (isLoaded()) showRides(shownOnMap());
});
whenAnnounced(TOUR_CLOSED, () => {
  if (!isLoaded() || state.openCollectionId !== shownId) return;
  // A phone showed the tour on the small map of its panel, which was no place the rider chose.
  if (isMobileLayout()) forgetFit();
  render();
  showRides(shownOnMap());
  if (dom.collectionPanel.contains(document.activeElement)) return;
  if (!focusRide(openedRideId)) dom.collectionTitle.focus();
});
// The session has ended; its address stays, so that signing in again opens it.
whenAnnounced(COLLECTIONS_CHANGED, () => {
  if (!state.openCollectionId && shownId) leavePanel();
});

menu.setupTourMenu({
  onOpen: openRide,
  onWrite: (tourId) =>
    writeAboutRide({ collection: view().collection, ride: rideOf(tourId), change }),
  onShare: (tourId) => {
    const ride = rideOf(tourId);
    shareRides([ride], ride.tour.name);
  },
  onEarlier: moveRideBy(-1),
  onLater: moveRideBy(1),
  onRemove: removeRide,
});
setupCollectionMenu({ view, change, close: closeCollectionPanel });
dom.collectionTourList.addEventListener('click', pressRow);
dom.closeCollectionButton.addEventListener('click', closeCollectionPanel);
dom.retryCollectionButton.addEventListener('click', load);
dom.chooseHighlightsButton.addEventListener('click', chooseHighlights);
dom.shareCollectionButton.addEventListener('click', () =>
  shareRides(view().rides, view().collection.name),
);
