import * as i18n from './i18n.js';
import {
  formatDate,
  formatDistance,
  formatElevation,
  formatDuration,
  formatSpeed,
} from '../lib/format.js';
import { buildTourPatch, toDateInputValue } from '../lib/tours.js';
import { parseErrorMessage } from '../lib/upload.js';
import { state } from './state.js';
import { apiRequest } from './api.js';
import { toast } from './toast.js';
import {
  redrawSelectedToursInPlace,
  renderRoutes,
  renderSelectedToursRoutes,
  SINGLE_TOUR_PADDING_PX,
} from './routes.js';
import { routePointSets } from '../lib/routes.js';
import { renderPins } from './pins.js';
import { ensureDetail } from './tourData.js';
import { renderCollectionsOfTour } from './collectionsOfTour.js';
import { resetImageSection, renderGallery } from './gallery.js';
import { announce, TOUR_CLOSED, TOURS_CHANGED } from './events.js';
import { showTab } from './sidebarTabs.js';
import {
  refreshMapSize,
  isMobileLayout,
  moveMapIntoDetailPanel,
  restoreMapToAppLayout,
} from './map.js';
import {
  showElement,
  hideElement,
  setVisible,
  isHidden,
  focusTourRow,
  appLayout,
  mapEmptyOverlay,
  mapLoadErrorOverlay,
  mapLoadingOverlay,
  mobileMapButton,
  detailPanel,
  detailName,
  detailDate,
  detailDistance,
  detailElevationGain,
  detailDuration,
  detailAverageSpeed,
  detailMovingTime,
  detailElevationLoss,
  detailMinElevation,
  detailMaxElevation,
  detailDescription,
  editModal,
  editNameInput,
  editDateInput,
  editDescriptionInput,
  editError,
  submitEditButton,
} from './dom.js';
import { openModal, closeModal, currentOpenModal } from './modal.js';
import { pushLayer, releaseLayer, syncUrl } from './router.js';

const t = i18n.t;

const selectedTour = () => state.tours.find((tour) => tour.id === state.selectedTourId);

// Resolves to whether the tour is still selected once its detail has loaded.
async function focusTourOnMap(tour) {
  const loaded = await ensureDetail(tour);
  if (state.selectedTourId !== tour.id) return false;
  if (!loaded) toast(t('toast.tourDetailError'), { type: 'error' });
  hideElement(mapEmptyOverlay);
  hideElement(mapLoadErrorOverlay);
  hideElement(mapLoadingOverlay);
  renderRoutes(routePointSets([tour]), SINGLE_TOUR_PADDING_PX);
  renderPins();
  return true;
}

export async function selectTour(tourId) {
  const tour = state.tours.find((candidate) => candidate.id === tourId);
  if (!tour) return;

  const panelWasOpen = !isHidden(detailPanel);
  // The planner's close shows the tour from before it again, which is no reason to switch tabs.
  if (tourId !== state.selectedTourId) showTab('done');
  state.selectedTourId = tourId;
  announce(TOURS_CHANGED);
  renderDetailPanel(tour);
  // The list re-render took the focused row with it; the heading also announces the tour.
  detailName.focus();
  // Pushed after the URL shows the tour, so Back closes the panel and keeps the selection.
  // Switching tours in an open panel reuses its entry, so one Back always closes it.
  if (panelWasOpen) syncUrl();
  else pushLayer(closeDetailPanel);
  state.detailLoading = focusTourOnMap(tour).then((stillSelected) => {
    if (!stillSelected) return;
    renderDetailMeta(tour); // these metrics arrive only with the detail
    renderGallery(tour);
  });
  await state.detailLoading;
}

/** Opens a tour that was just stored, unless the rider has gone on to the planner or a dialog. */
export async function selectNewTour(tourId) {
  if (!state.planning && !currentOpenModal()) await selectTour(tourId);
}

/** Puts the map where the layout the page just changed to shows it, with the open tour in view. */
export async function moveMapToLayout() {
  const onPhone = isMobileLayout();
  if (!onPhone) restoreMapToAppLayout();
  const tour = selectedTour();
  if (tour && !state.planning) {
    if (onPhone && !appLayout.classList.contains('map-expanded')) moveMapIntoDetailPanel();
    await focusTourOnMap(tour);
  } else if (!onPhone) {
    // The phone layout left the routes unloaded until its map opened.
    await renderSelectedToursRoutes();
  }
}

// Only "Show all tours" (desktop) or reopening the map (mobile) singles out a tour again.
export function closeDetailPanel() {
  const closedTourId = state.selectedTourId;
  const focusWasInPanel = detailPanel.contains(document.activeElement);
  hideElement(detailPanel);
  releaseLayer(closeDetailPanel);
  const wasMobile = isMobileLayout();
  if (wasMobile) restoreMapToAppLayout();
  state.selectedTourId = null;
  announce(TOURS_CHANGED);
  syncUrl();
  // Mobile's map is off-screen; it draws fresh when reopened.
  if (!wasMobile) redrawSelectedToursInPlace();
  announce(TOUR_CLOSED);
  refreshMapSize();
  if (focusWasInPanel) focusTourRow(closedTourId);
}

// What the form was filled with, and for which tour: closing it keeps unsaved edits until a save
// succeeds.
const NO_DRAFT = { tourId: '' };
let draft = NO_DRAFT;

// Read from the inputs, as a text area turns the line breaks of a stored text into its own.
const typedEdit = () => ({
  name: editNameInput.value,
  description: editDescriptionInput.value,
  date: editDateInput.value,
});

const editPatch = () =>
  buildTourPatch({ filled: draft.filled, typed: typedEdit(), createdAt: draft.createdAt });

const hasUnsavedEdits = (tour) => draft.tourId === tour.id && Object.keys(editPatch()).length > 0;

export function openEdit() {
  const tour = selectedTour();
  if (!tour) return;
  if (!hasUnsavedEdits(tour)) {
    editNameInput.value = tour.name || '';
    editDateInput.value = toDateInputValue(tour.createdAt);
    editDescriptionInput.value = tour.description || '';
    draft = { tourId: tour.id, filled: typedEdit(), createdAt: tour.createdAt };
  }
  hideElement(editError);
  openModal(editModal);
}

export function closeEdit() {
  closeModal(editModal);
}

// In the form of the tour it is about, or named in a toast once that form is no longer open.
function reportEditProblem(tour, problem) {
  if (draft.tourId === tour.id && currentOpenModal() === editModal) {
    editError.textContent = problem;
    showElement(editError);
  } else if (state.user) {
    toast(t('toast.problemWith', { name: tour.name, problem }), { type: 'error' });
  }
}

export async function submitEdit(event) {
  event.preventDefault();
  const tour = selectedTour();
  if (!tour || submitEditButton.disabled) return;

  hideElement(editError);
  // Busy until answered, so a second click or Enter cannot send the PATCH twice.
  submitEditButton.disabled = true;
  try {
    await saveEdit(tour);
  } finally {
    submitEditButton.disabled = false;
  }
}

async function saveEdit(tour) {
  const { response, networkError } = await apiRequest(`/api/v1/tours/${tour.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(editPatch()),
  });
  if (networkError) {
    reportEditProblem(tour, t('errors.network'));
    return;
  }
  if (!response.ok) {
    const problem = parseErrorMessage(await response.text(), t('errors.saveChanges'));
    reportEditProblem(tour, i18n.tApi(problem));
    return;
  }
  const updated = await response.json();
  Object.assign(tour, {
    name: updated.name,
    description: updated.description,
    createdAt: updated.createdAt,
  });
  // While the answer was on its way, the rider may have closed the tour or opened another.
  if (draft.tourId === tour.id) {
    draft = NO_DRAFT;
    closeEdit();
  }
  announce(TOURS_CHANGED);
  if (state.selectedTourId === tour.id) renderDetailMeta(tour);
}

// A tour from before these stats has none: its row hides rather than showing "—".
function renderOptionalStat({ element, value, format, locale }) {
  setVisible(element.parentElement, typeof value === 'number');
  element.textContent = format(value, locale);
}

function renderOptionalStats(tour, locale) {
  const stats = [
    { element: detailMovingTime, value: tour.movingSeconds, format: formatDuration },
    { element: detailElevationLoss, value: tour.elevationLoss, format: formatElevation },
    { element: detailMinElevation, value: tour.minElevation, format: formatElevation },
    { element: detailMaxElevation, value: tour.maxElevation, format: formatElevation },
  ];
  for (const stat of stats) renderOptionalStat({ ...stat, locale });
}

function renderDetailMeta(tour) {
  const locale = i18n.intlLocale();
  detailName.textContent = tour.name;
  detailDate.textContent = formatDate(tour.createdAt, locale);
  detailDistance.textContent = formatDistance(tour.distance, locale);
  detailElevationGain.textContent = formatElevation(tour.elevationGain, locale);
  detailDuration.textContent = formatDuration(tour.durationSeconds, locale);
  detailAverageSpeed.textContent = formatSpeed(tour.avgSpeed, locale);
  renderOptionalStats(tour, locale);
  detailDescription.textContent = tour.description || '';
}

function renderDetailPanel(tour) {
  renderDetailMeta(tour);
  renderCollectionsOfTour();
  resetImageSection();
  showElement(detailPanel);
  if (isMobileLayout()) moveMapIntoDetailPanel();
  // Hidden, not just covered: it would stay focusable behind the full-screen panel.
  hideElement(mobileMapButton);
  refreshMapSize();
}

// A navigation reports no failure, so an expired URL would save storage's XML error as .gpx.
export async function downloadSelectedGpx() {
  const tour = selectedTour();
  if (!tour) return;
  const loaded = await ensureDetail(tour);
  if (!loaded || !tour.gpxFileUrl) {
    toast(t('toast.gpxDownloadError'), { type: 'error' });
    return;
  }
  const link = document.createElement('a');
  link.href = tour.gpxFileUrl;
  link.click();
}
