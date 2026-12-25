import { queueMapDataLoads } from '../lib/mapData.js';
import { hasNoPoints, routePointSets, selectionKey, tourOfPoints } from '../lib/routes.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import { isMobileLayout, listFollowsMap, map, rememberCamera, whenCameraFree } from './map.js';
import { announce, TOURS_CHANGED } from './events.js';
import {
  showElement,
  hideElement,
  setVisible,
  mapEmptyOverlay,
  mapLoadErrorOverlay,
  mapLoadErrorReason,
  mapLoadingOverlay,
} from './dom.js';
import { linesHereButton } from './collectionDom.js';
import { apiFetch } from './api.js';
import { renderPins } from './pins.js';

const L = window.L;

export const ALL_TOURS_PADDING_PX = 40;
export const SINGLE_TOUR_PADDING_PX = 60;

// How long a second tap may follow the first.
const DOUBLE_TAP_MS = 300;

const ensureMapData = queueMapDataLoads();

// One line per point set while it is drawn, so a render adds and removes only what changed (#580).
const drawnLines = new Map();

export function clearRouteLayer() {
  if (state.routeLayer) {
    map.removeLayer(state.routeLayer);
    state.routeLayer = null;
  }
  drawnLines.clear();
  map.getContainer().dataset.routeLines = '0';
}

// Leaflet reports the topmost line within the tolerance, and another may lie closer.
function nearestPoints(layerPoint) {
  const distances = [...drawnLines].map(([points, line]) => ({
    points,
    distance: line.closestLayerPoint(layerPoint)?.distance ?? Infinity,
  }));
  return distances.reduce((nearest, other) =>
    other.distance <= nearest.distance ? other : nearest,
  ).points;
}

// The map is a collection's until a tour is opened from it.
const isCollectionShown = () => state.openCollectionId !== '' && state.selectedTourId === null;
const isMapTaken = () => state.planning || isCollectionShown();

let tapTimer;

// Waits for a second tap: a double tap zooms, on a line as beside it.
function announceTappedTour({ layerPoint }) {
  const tour = tourOfPoints(state.tours, nearestPoints(layerPoint));
  clearTimeout(tapTimer);
  tapTimer = setTimeout(() => {
    if (tour && tour.id !== state.selectedTourId) map.fire('routetap', { tourId: tour.id });
  }, DOUBLE_TAP_MS);
}
map.on('dblclick', () => clearTimeout(tapTimer));

/** `open` gets the id of the tour whose line was tapped, unless that tour is open already. */
export function whenRouteTapped(open) {
  map.on('routetap', ({ tourId }) => open(tourId));
}

// Without a pointer no line can be tapped: this picks one in the middle of the map.
async function chooseLineAtCentre() {
  const { openLineChooser } = await import('./lineChooser.js');
  openLineChooser({
    entries: [],
    at: map.latLngToContainerPoint(map.getCenter()),
    onChoose: (tourId) => map.fire('routetap', { tourId }),
  });
}
linesHereButton.addEventListener('click', chooseLineAtCentre);

function drawRoutes(pointSets) {
  const wanted = new Set(pointSets.filter((points) => points.length > 1));
  if (!state.routeLayer) state.routeLayer = L.layerGroup().addTo(map);
  for (const [points, line] of drawnLines) {
    if (wanted.has(points)) continue;
    state.routeLayer.removeLayer(line);
    drawnLines.delete(points);
  }
  for (const points of wanted) {
    if (drawnLines.has(points)) continue;
    const line = L.polyline(points, state.lineStyle).on('click', announceTappedTour);
    drawnLines.set(points, line);
    state.routeLayer.addLayer(line);
  }
  // Lines on the canvas renderer leave no element behind, so a test counts them here.
  map.getContainer().dataset.routeLines = String(wanted.size);
}

// Restyles in place, so dragging a slider neither rebuilds the layers nor moves the camera.
export function redrawRoutes() {
  state.routeLayer?.eachLayer((layer) => layer.setStyle(state.lineStyle));
}

export function fitToPoints(pointSets, paddingPx) {
  const allPoints = pointSets.flat();
  if (allPoints.length === 0) return;
  whenCameraFree((moveOptions) => {
    // The container may have resized since Leaflet last measured it (mobile sidebar, toolbar).
    map.invalidateSize();
    map.fitBounds(L.latLngBounds(allPoints), { padding: [paddingPx, paddingPx], ...moveOptions });
  });
}

/** Moves the map to all tours whose points have been loaded. */
export const fitAllTours = () => fitToPoints(routePointSets(state.tours), ALL_TOURS_PADDING_PX);

export function renderRoutes(pointSets, paddingPx) {
  if (isMapTaken()) return;
  drawRoutes(pointSets);
  fitToPoints(pointSets, paddingPx);
}

export async function loadMapData(pendingMapResponse) {
  try {
    await ensureMapData({
      apiFetch,
      tours: state.tours,
      now: Date.now(),
      pendingResponse: pendingMapResponse,
    });
    // The in-view list leaves out a tour until its points are there.
    if (listFollowsMap()) announce(TOURS_CHANGED);
    return true;
  } catch (error) {
    console.error(error);
    mapLoadErrorReason.textContent = i18n.tApi(error.problem ?? '');
    return false;
  }
}

// The map shows that tour by now, and must not leave it for others.
const isTourOpenedSince = (openBefore) =>
  state.selectedTourId !== null && state.selectedTourId !== openBefore;

async function loadAllPointSets(pendingMapResponse) {
  const openBefore = state.selectedTourId;
  showElement(mapLoadingOverlay);
  const loaded = await loadMapData(pendingMapResponse);
  hideElement(mapLoadingOverlay);
  return {
    pointSets: routePointSets(state.tours),
    loaded,
    tourOpened: isTourOpenedSince(openBefore),
  };
}

function showOverlays({ pointSets, loaded }) {
  const empty = hasNoPoints(pointSets);
  const failed = state.toursLoadFailed || !loaded;
  setVisible(mapLoadErrorOverlay, empty && failed);
  setVisible(mapEmptyOverlay, empty && !failed);
  renderPins();
}

const fitAllRoutes = (pointSets) => renderRoutes(pointSets, ALL_TOURS_PADDING_PX);

export async function renderAllRoutes({ pendingMapResponse } = {}) {
  const { pointSets, loaded, tourOpened } = await loadAllPointSets(pendingMapResponse);
  if (tourOpened || isCollectionShown()) return;
  fitAllRoutes(pointSets);
  showOverlays({ pointSets, loaded });
}

// Closing a tour on desktop leaves the camera alone; only "Show all tours" re-fits.
export async function redrawAllRoutesInPlace() {
  const { pointSets, loaded, tourOpened } = await loadAllPointSets();
  if (isMapTaken() || tourOpened) return;
  drawRoutes(pointSets);
  showOverlays({ pointSets, loaded });
}

// Falls back to every tour when nothing is checked, so the map never goes blank.
async function showSelectedTours({ showAll, showPointSets }) {
  if (state.selectedIds.size === 0) {
    await showAll();
    // A tour was checked while every route was loading.
    if (state.selectedIds.size !== 0) await showSelectedTours({ showAll, showPointSets });
    return;
  }
  const openBefore = state.selectedTourId;
  const requested = selectionKey(state.selectedIds);
  const loaded = await loadMapData();
  if (isMapTaken() || isTourOpenedSince(openBefore)) return;
  if (selectionKey(state.selectedIds) !== requested) return;
  const pointSets = routePointSets(state.tours.filter((tour) => state.selectedIds.has(tour.id)));
  showPointSets(pointSets);
  showOverlays({ pointSets, loaded });
}

export const renderSelectedToursRoutes = () =>
  showSelectedTours({ showAll: renderAllRoutes, showPointSets: fitAllRoutes });

export const redrawSelectedToursInPlace = () =>
  showSelectedTours({ showAll: redrawAllRoutesInPlace, showPointSets: drawRoutes });

/**
 * Asked before planning takes the map, answers how to show the tours again after it. With the
 * in-view filter on, the camera goes back, so the list is the same. Before the first route is
 * drawn there is no view worth going back to.
 */
export function toursAfterPlanning() {
  const inViewCounts = state.filterInView && !isMobileLayout();
  if (!inViewCounts || !state.routeLayer) return renderSelectedToursRoutes;
  const moveCameraBack = rememberCamera();
  return () => {
    moveCameraBack();
    return redrawSelectedToursInPlace();
  };
}
