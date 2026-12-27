import * as i18n from './i18n.js';
import { sidebarViewState } from '../lib/sidebarView.js';
import { state } from './state.js';
import { apiFetch } from './api.js';
import { loadMapData, redrawSelectedToursInPlace, renderAllRoutes } from './routes.js';
import { announce, LISTS_REDRAWN, TOURS_LOADED, TOURS_WANTED, whenAnnounced } from './events.js';
import { isMapShown, isMobileLayout, listFollowsMap } from './map.js';
import { selectTour } from './tourPanel.js';
import { openCollection, renderCollectionsOfTour } from './collectionList.js';
import { collectSelectedButton, tripFromSelectedButton } from './collectionDom.js';
import { startIn } from './places.js';
import { renderTourList } from './tourList.js';
import { renderSidebarTabs } from './sidebarTabs.js';
import { consumeDeepLink, syncUrl } from './router.js';
import { offline } from './offlineState.js';
import { lazily } from './screens.js';
import { toast } from './toast.js';
import { pendingKeys } from './undoableAction.js';
import { tourKey, withKnownTours } from '../lib/tours.js';
import {
  focusRowAt,
  hideElement,
  mapLoadingOverlay,
  setVisible,
  tourList,
  noToursState,
  tourLoadError,
  toursOffline,
  tourLoading,
  tourControls,
  searchScreen,
  selectModeButton,
  inViewToggle,
  lineStyleControl,
  showAllButton,
  selectionBar,
  selectionCount,
  listStatus,
  deleteSelectedButton,
  authPrompt,
} from './dom.js';

const t = i18n.t;

async function readTours() {
  const response = await apiFetch('/api/v1/tours');
  if (!response.ok) throw new Error('load failed');
  // A tour deleted within the Undo window is gone for the rider, whatever the server still says.
  const pending = pendingKeys();
  const listed = (await response.json()).filter((tour) => !pending.has(tourKey(tour.id)));
  return withKnownTours(listed, state.tours);
}

async function fetchTours() {
  state.toursLoadFailed = false;
  try {
    state.tours = await readTours();
  } catch {
    state.tours = [];
    state.toursLoadFailed = true;
    // Without a network there is a trip to look at, and a line that says why the rides are missing.
    if (!offline.since()) toast(t('toast.toursLoadError'), { type: 'error' });
  } finally {
    state.loadingTours = false;
  }
}

async function showFetchedTours() {
  await fetchTours();
  const retryHadFocus = tourLoadError.contains(document.activeElement);
  renderSidebar();
  // Loaded, the button that had the focus is gone.
  if (retryHadFocus && !state.toursLoadFailed) focusRowAt(tourList, 0);
}

/** Reads the list again behind whatever is on screen; if that fails, it rejects and changes nothing. */
export async function refreshTours() {
  state.tours = await readTours();
  state.toursLoadFailed = false;
  renderSidebar();
  const mapShowsTours = isMapShown() && !state.planning && !state.selectedTourId;
  if (mapShowsTours) await redrawSelectedToursInPlace();
  else if (listFollowsMap()) await loadMapData();
}
const loadYearAgo = lazily(() => import('./yearAgo.js'));
whenAnnounced(TOURS_LOADED, async () => {
  const { renderYearAgo } = await loadYearAgo();
  renderYearAgo();
});

// Whoever asks has told the rider what is wrong, so a failure needs no word of its own.
whenAnnounced(TOURS_WANTED, () => refreshTours().catch((reason) => console.warn(reason)));

// Only the first load has a deep link; consuming it keeps a retry from reopening it.
async function openDeepLink() {
  const { tourId, collectionId, dayId, view } = consumeDeepLink();
  // Opened behind the planner, it would take the phone's map and the next Back step; after a tour
  // uploaded while the list loaded, that tour's place.
  const isPlannerNext = state.planning || state.awaitedScreen.name === 'planner';
  if (isPlannerNext || state.selectedTourId) return;
  if (collectionId) {
    // Where Back leads from it.
    startIn('collections');
    await openCollection(collectionId, { dayId, view });
  }
  if (!tourId) return;
  if (state.tours.some((tour) => tour.id === tourId)) await selectTour(tourId);
  else syncUrl(); // an unknown or deleted tour leaves the URL
}

export async function loadTours() {
  setVisible(mapLoadingOverlay, isMapShown());
  // The phone layout shows the list first and the map only as a place of its own, which loads /map (#580).
  if (isMobileLayout()) {
    await showFetchedTours();
    announce(TOURS_LOADED);
    // The place already, from the address or a quick tap: nothing else would draw the routes.
    if (isMapShown()) renderAllRoutes();
    else hideElement(mapLoadingOverlay);
    await openDeepLink();
    return;
  }
  // Started with /api/v1/tours: a cold backend then pays its start-up latency once.
  const pendingMapResponse = apiFetch('/api/v1/map');
  // Marked handled: ensureMapData awaits it only while a tour still lacks map data.
  pendingMapResponse.catch(() => {});
  await showFetchedTours();
  // In this order, so the tour counts as opened while the routes load and keeps the map.
  await Promise.all([renderAllRoutes({ pendingMapResponse }), openDeepLink()]);
  announce(TOURS_LOADED);
}

const viewState = () =>
  sidebarViewState({
    signedIn: Boolean(state.user),
    loadingTours: state.loadingTours,
    toursLoadFailed: state.toursLoadFailed,
    tourCount: state.tours.length,
  });

/** Search and sort apply to both lists, the selection to the one that is shown. */
export function renderListControls() {
  announce(LISTS_REDRAWN);
  const isPlanned = state.sidebarTab === 'planned';
  const hasPlans = state.plans.length > 0;
  const { hasTours, loading } = viewState();
  const hasRows = isPlanned ? hasPlans : hasTours;
  const { size } = isPlanned ? state.selectedPlanIds : state.selectedIds;
  setVisible(tourControls, loading || hasPlans || hasTours);
  const hasCollections = state.collections.length + state.trips.length > 0;
  setVisible(searchScreen, loading || hasPlans || hasTours || hasCollections);
  selectModeButton.disabled = !hasRows;
  selectModeButton.setAttribute('aria-pressed', String(state.selectMode));
  setVisible(selectionBar, hasRows && state.selectMode);
  selectionCount.textContent = t('sidebar.selectedCount', { count: size });
  if (state.selectMode) listStatus.textContent = selectionCount.textContent;
  deleteSelectedButton.disabled = size === 0;
  collectSelectedButton.disabled = size === 0;
  setVisible(tripFromSelectedButton, isPlanned);
  tripFromSelectedButton.disabled = size === 0;
}

function renderShowAllButton(hasTours) {
  setVisible(showAllButton, hasTours);
  const selectedTour = hasTours && state.tours.find((tour) => tour.id === state.selectedTourId);
  showAllButton.classList.toggle('active', Boolean(selectedTour));
  // With a tour open it leaves that tour; otherwise it only re-fits the map to every route.
  showAllButton.textContent = selectedTour ? t('tours.backToAll') : t('tours.fitAll');
}

export function renderSidebar() {
  const { signedIn, loading, failed, empty, hasTours } = viewState();
  const isOffline = Boolean(offline.since());

  renderSidebarTabs();
  setVisible(authPrompt, !signedIn);
  setVisible(tourLoading, loading);
  // Said once, whichever list is open; the trip on this device is among the collections.
  setVisible(toursOffline, failed && isOffline);
  setVisible(tourLoadError, failed && !isOffline);
  setVisible(noToursState, empty);
  setVisible(lineStyleControl, hasTours);
  setVisible(tourList, hasTours);
  // Outside its panel, but the done tab's: plans are not on the map.
  setVisible(inViewToggle, hasTours && state.sidebarTab === 'done');
  renderShowAllButton(hasTours);
  renderListControls();
  renderCollectionsOfTour();
  renderTourList({ signedIn, loading, failed, hasTours });
}
