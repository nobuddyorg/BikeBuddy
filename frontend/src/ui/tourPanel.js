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
import { figureParts } from './figureList.js';
import { toast } from './toast.js';
import { redrawSelectedToursInPlace, renderSelectedToursRoutes, showCardOnMap } from './routes.js';
import { renderPins } from './pins.js';
import { ensureDetail } from './tourData.js';
import { resetImageSection, renderGallery } from './gallery.js';
import { announce, TOUR_CLOSED, TOURS_CHANGED } from './events.js';
import { showTab } from './sidebarTabs.js';
import {
  refreshMapSize,
  isMapShown,
  isMobileLayout,
  moveMapIntoDetailPanel,
  restoreMapToAppLayout,
} from './map.js';
import {
  showElement,
  hideElement,
  setVisible,
  isHidden,
  appLayout,
  mapEmptyOverlay,
  mapLoadErrorOverlay,
  mapLoadingOverlay,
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
  detailLoadError,
  tourImages,
  editModal,
  editNameInput,
  editDateInput,
  editDescriptionInput,
  editError,
  submitEditButton,
} from './dom.js';
import { focusTourRow } from './listFocus.js';
import { openModal, closeModal, currentOpenModal } from './modal.js';
import { pushLayer, releaseLayer, syncUrl } from './router.js';

const t = i18n.t;

const selectedTour = () => state.tours.find((tour) => tour.id === state.selectedTourId);

function showDetailLoading(isLoading) {
  setVisible(mapLoadingOverlay, isLoading);
  tourImages.ariaBusy = String(isLoading);
}

// Resolves to whether the tour is still selected once its detail has loaded.
async function focusTourOnMap(tour) {
  hideElement(detailLoadError);
  hideElement(mapEmptyOverlay);
  hideElement(mapLoadErrorOverlay);
  showDetailLoading(true);
  const loaded = await ensureDetail(tour);
  if (state.selectedTourId !== tour.id) return false;
  showDetailLoading(false);
  setVisible(detailLoadError, !loaded && !tour.detailLoaded);
  showCardOnMap();
  renderPins();
  return true;
}

function showDetail(tour) {
  state.detailLoading = focusTourOnMap(tour).then((stillSelected) => {
    if (!stillSelected) return;
    renderDetailMeta(tour); // these metrics arrive only with the detail
    renderGallery(tour);
  });
  return state.detailLoading;
}

/** After a failure, on the rider's tap. */
export function retryDetail() {
  detailName.focus();
  return showDetail(selectedTour());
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
  // The heading announces the tour.
  detailName.focus();
  // Pushed after the URL shows the tour, so Back closes the panel and keeps the selection.
  // Switching tours in an open panel reuses its entry, so one Back always closes it.
  if (panelWasOpen) syncUrl();
  else pushLayer(closeDetailPanel);
  await showDetail(tour);
}

/** Puts the map where the layout the page just changed to shows it, with the open tour in view. */
export async function moveMapToLayout() {
  const onPhone = isMobileLayout();
  if (!onPhone) restoreMapToAppLayout();
  const tour = selectedTour();
  if (tour && !state.planning) {
    if (onPhone && !appLayout.classList.contains('map-expanded')) moveMapIntoDetailPanel();
    const isComplete = isHidden(detailLoadError);
    await (isComplete ? focusTourOnMap(tour) : showDetail(tour));
  } else if (isMapShown()) {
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
  if (isMobileLayout()) restoreMapToAppLayout();
  state.selectedTourId = null;
  showDetailLoading(false);
  announce(TOURS_CHANGED);
  syncUrl();
  // Off-screen it draws fresh when its place is opened.
  if (isMapShown()) redrawSelectedToursInPlace();
  refreshMapSize();
  if (focusWasInPanel) focusTourRow(closedTourId);
  // Last: what the tour was opened from takes the focus to its own row.
  announce(TOUR_CLOSED);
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
  const sent = typedEdit();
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
  // While the answer was on its way, the rider may have opened another tour, or typed on.
  if (draft.tourId === tour.id) {
    draft = { ...draft, filled: sent, createdAt: tour.createdAt };
    if (!hasUnsavedEdits(tour)) {
      draft = NO_DRAFT;
      closeEdit();
    }
  }
  announce(TOURS_CHANGED);
  if (state.selectedTourId === tour.id) renderDetailMeta(tour);
}

const isKnown = (value) => typeof value === 'number';

/** What a tour is asked for first, in one line. */
function renderFigures(tour, locale) {
  const figures = [
    [detailDistance, 'detail.distance', tour.distance, formatDistance],
    [detailMovingTime, 'detail.movingTime', tour.movingSeconds, formatDuration],
    [detailElevationGain, 'detail.elevationGain', tour.elevationGain, formatElevation],
  ];
  for (const [element, key, value, format] of figures) {
    setVisible(element, isKnown(value));
    element.replaceChildren(...figureParts({ text: format(value, locale), name: t(key) }));
  }
}

/** The others, each below its name; a tour from before they were read out of the GPX has none. */
function renderStats(tour, locale) {
  const stats = [
    [detailAverageSpeed, tour.avgSpeed, formatSpeed],
    [detailDuration, tour.durationSeconds, formatDuration],
    [detailElevationLoss, tour.elevationLoss, formatElevation],
    [detailMinElevation, tour.minElevation, formatElevation],
    [detailMaxElevation, tour.maxElevation, formatElevation],
  ];
  for (const [element, value, format] of stats) {
    setVisible(element.parentElement, isKnown(value));
    element.textContent = format(value, locale);
  }
}

function renderDetailMeta(tour) {
  const locale = i18n.intlLocale();
  detailName.textContent = tour.name;
  detailName.title = tour.name;
  detailDate.textContent = formatDate(tour.createdAt, locale);
  renderFigures(tour, locale);
  renderStats(tour, locale);
  detailDescription.textContent = tour.description || '';
}

function renderDetailPanel(tour) {
  renderDetailMeta(tour);
  resetImageSection();
  showElement(detailPanel);
  if (isMobileLayout()) moveMapIntoDetailPanel();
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
