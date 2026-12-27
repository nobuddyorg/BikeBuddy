import { queueMapDataLoads } from '../lib/mapData.js';
import { FREE_PX, roomAroundRoute } from '../lib/mapSizes.js';
import { dottedLine, paleLine } from '../lib/lineStyle.js';
import { hasNoPoints, routePointSets, selectionKey, tourOfPoints } from '../lib/routes.js';
import * as i18n from './i18n.js';
import { offline } from './offlineState.js';
import { state } from './state.js';
import {
  coveredByCard,
  isMobileLayout,
  listFollowsMap,
  map,
  rememberCamera,
  whenCameraFree,
} from './map.js';
import { announce, TOURS_CHANGED } from './events.js';
import {
  showElement,
  setVisible,
  mapEmptyOverlay,
  mapEmptyText,
  mapUploadButton,
  mapLoadErrorOverlay,
  mapLoadErrorReason,
  mapLoadingOverlay,
} from './dom.js';
import { apiFetch } from './api.js';
import { NO_LINES, offerLines, tourEntry, unlessDoubleTap } from './linePicker.js';
import { renderPins, showsPins } from './pins.js';

const L = window.L;

export const ALL_TOURS_PADDING_PX = 40;
const SINGLE_TOUR_PADDING_PX = 60;

const ensureMapData = queueMapDataLoads();

// One line per point set while it is drawn, so a render adds and removes only what changed (#580).
const drawnLines = new Map();
// Those of them that lie around what an open card is about.
let paleSets = new Set();

export function clearRouteLayer() {
  if (state.routeLayer) {
    map.removeLayer(state.routeLayer);
    state.routeLayer = null;
  }
  drawnLines.clear();
  map.getContainer().dataset.routeLines = '0';
  offerLines(NO_LINES);
}

/** The tour or the plan whose card is open; '' for none. */
export const openCardId = () => state.selectedTourId ?? state.openPlan.id;
const isCardOpen = () => openCardId() !== '';
// The map is a collection's until a tour is opened from it.
const isCollectionShown = () => state.openCollectionId !== '' && !isCardOpen();
/** The ticked ones, in place of the tours (selectedPlansMap.js); a phone has no map beside the list. */
export const arePlansOnMap = () =>
  state.selectedPlanIds.size > 0 &&
  !isMobileLayout() &&
  !(state.planning || isCardOpen() || isCollectionShown());
const isMapLent = () => isCollectionShown() || arePlansOnMap();
const isMapTaken = () => state.planning || isMapLent();

// A drawn line may be of a track that was fetched again since, or of a tour deleted since.
function drawnTours() {
  const partsById = new Map();
  for (const points of drawnLines.keys()) {
    const tour = tourOfPoints(state.tours, points);
    if (!tour || tour.id === state.selectedTourId) continue;
    partsById.set(tour.id, [...(partsById.get(tour.id) ?? []), points]);
  }
  return [...partsById].map(([id, parts]) => ({ id, parts }));
}

const tourLines = {
  lines: drawnTours,
  weight: () => state.lineStyle.weight,
  entry: tourEntry,
  onPick: ({ id }) => unlessDoubleTap(() => map.fire('routetap', { tourId: id })),
  onMiss: () => {},
};

/** `open` gets the id of the tour whose line was tapped, unless that tour is open already. */
export function whenRouteTapped(open) {
  map.on('routetap', ({ tourId }) => open(tourId));
}

const isDrawable = ({ length }) => length > 1;

/** What stands out comes last and so on top; the plan whose card is open always does. */
function drawRoutes(outstanding, around = []) {
  const strong = [...outstanding, state.openPlan.points].filter(isDrawable);
  paleSets = new Set(around.filter(isDrawable));
  strong.forEach((points) => paleSets.delete(points));
  const wanted = new Set([...paleSets, ...strong]);
  if (!state.routeLayer) state.routeLayer = L.layerGroup().addTo(map);
  for (const [points, line] of drawnLines) {
    if (wanted.has(points)) continue;
    state.routeLayer.removeLayer(line);
    drawnLines.delete(points);
  }
  for (const points of wanted) {
    if (drawnLines.has(points)) continue;
    const line = L.polyline(points, state.lineStyle);
    drawnLines.set(points, line);
    state.routeLayer.addLayer(line);
  }
  redrawRoutes();
  if (paleSets.size > 0) strong.forEach((points) => drawnLines.get(points).bringToFront());
  // Lines on the canvas renderer leave no element behind, so a test counts them here.
  const { dataset } = map.getContainer();
  dataset.routeLines = String(wanted.size - paleSets.size);
  dataset.paleLines = String(paleSets.size);
  offerLines(tourLines);
}

function styleOf(points) {
  if (points === state.openPlan.points) return dottedLine(state.lineStyle);
  return paleSets.has(points) ? paleLine(state.lineStyle) : state.lineStyle;
}

// Restyles in place, so dragging a slider neither rebuilds the layers nor moves the camera.
export function redrawRoutes() {
  drawnLines.forEach((line, points) => line.setStyle(styleOf(points)));
}

/** On the map, as close as it can come. */
function widthOf(bounds) {
  const zoom = map.getBoundsZoom(bounds, false, L.point(2 * FREE_PX, 2 * FREE_PX));
  const [east, west] = [bounds.getNorthEast(), bounds.getSouthWest()];
  return map.project(east, zoom).x - map.project(west, zoom).x;
}

/** What stays free around the lines: on a phone as little as can be, so that they fill the map. */
function roomAround(bounds, paddingPx) {
  if (!isMobileLayout()) return { top: paddingPx, side: paddingPx };
  const { offsetHeight: mapHeight, offsetWidth: mapWidth } = map.getContainer();
  return roomAroundRoute({
    mapHeight,
    mapWidth,
    routeWidth: widthOf(bounds),
    hasPins: showsPins(),
  });
}

/** For map.fitBounds. @param {L.LatLngBounds} bounds @param {number} paddingPx beside a list or a card */
function paddingAround(bounds, paddingPx) {
  const { top, side } = roomAround(bounds, paddingPx);
  return { paddingTopLeft: [side, top], paddingBottomRight: [side + coveredByCard(), side] };
}

/** For map.getBoundsZoom, which takes both sides as one. */
function paddingSum(bounds, paddingPx) {
  const { paddingTopLeft, paddingBottomRight } = paddingAround(bounds, paddingPx);
  return L.point(paddingTopLeft).add(paddingBottomRight);
}

/** @type {{ points: [number, number][], paddingPx: number }} what the map was last moved to */
let lastFit = { points: [], paddingPx: 0 };

/** Before the map gets another height. @returns {() => void} shows the same again, unless the rider has looked elsewhere */
export function keepFit() {
  const { points, paddingPx } = lastFit;
  if (points.length === 0) return () => {};
  const bounds = L.latLngBounds(points);
  const isShown =
    map.getBounds().contains(bounds) &&
    map.getZoom() === map.getBoundsZoom(bounds, false, paddingSum(bounds, paddingPx));
  return () => isShown && fitToPoints([points], paddingPx);
}

export function fitToPoints(pointSets, paddingPx) {
  const allPoints = pointSets.flat();
  if (allPoints.length === 0) return;
  lastFit = { points: allPoints, paddingPx };
  whenCameraFree((moveOptions) => {
    // The container may have resized since Leaflet last measured it (mobile sidebar, toolbar).
    map.invalidateSize();
    const bounds = L.latLngBounds(allPoints);
    map.fitBounds(bounds, { ...paddingAround(bounds, paddingPx), ...moveOptions });
  });
}

/** Moves the map to all tours whose points have been loaded. */
export const fitAllTours = () => fitToPoints(routePointSets(state.tours), ALL_TOURS_PADDING_PX);

function renderRoutes(pointSets, paddingPx) {
  if (isMapTaken()) return;
  drawRoutes(pointSets);
  fitToPoints(pointSets, paddingPx);
}

// On a phone the open tour has the map to itself; elsewhere it lies among the rides that were shown.
function toursAroundCard() {
  const { tours, selectedIds, openCollectionId, collections, trips } = state;
  if (isMobileLayout()) return [];
  if (selectedIds.size > 0) return tours.filter(({ id }) => selectedIds.has(id));
  const opened = [...collections, ...trips].find(({ id }) => id === openCollectionId);
  return opened ? tours.filter(({ id }) => opened.tourIds.includes(id)) : tours;
}

const pointSetsOfTour = () =>
  routePointSets(state.tours.filter(({ id }) => id === state.selectedTourId));

function drawAroundCard() {
  if (!state.planning) drawRoutes(pointSetsOfTour(), routePointSets(toursAroundCard()));
}

/** Moves the map to the tour or plan whose card is open, with the other rides pale around it. */
export function showCardOnMap() {
  if (state.planning) return;
  drawAroundCard();
  fitToPoints([...pointSetsOfTour(), state.openPlan.points], SINGLE_TOUR_PADDING_PX);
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

// The map shows that tour or plan by now, and must not leave it for others.
const isCardOpenedSince = (openBefore) => isCardOpen() && openCardId() !== openBefore;

async function loadAllPointSets(pendingMapResponse) {
  showElement(mapLoadingOverlay);
  const loaded = await loadMapData(pendingMapResponse);
  setVisible(mapLoadingOverlay, state.loadingTours);
  return { pointSets: routePointSets(state.tours), loaded };
}

/** The same words as in the lists. */
function showEmptyMap({ isShown, isOffline }) {
  mapEmptyText.dataset.i18n = isOffline ? 'offline.onlyTrip' : 'map.emptyTitle';
  mapEmptyText.textContent = i18n.t(mapEmptyText.dataset.i18n);
  setVisible(mapUploadButton, !isOffline);
  setVisible(mapEmptyOverlay, isShown);
}

function showOverlays({ pointSets, loaded }) {
  const empty = hasNoPoints(pointSets);
  const failed = state.toursLoadFailed || !loaded;
  const isOffline = offline.since() !== undefined;
  setVisible(mapLoadErrorOverlay, empty && failed && !isOffline);
  showEmptyMap({ isShown: empty && !state.loadingTours && (!failed || isOffline), isOffline });
  renderPins();
}

const fitAllRoutes = (pointSets) => renderRoutes(pointSets, ALL_TOURS_PADDING_PX);

export async function renderAllRoutes({ pendingMapResponse } = {}) {
  const { pointSets, loaded } = await loadAllPointSets(pendingMapResponse);
  if (isCardOpen()) drawAroundCard();
  if (isCardOpen() || isMapLent()) return;
  fitAllRoutes(pointSets);
  showOverlays({ pointSets, loaded });
}

// Closing a tour on desktop leaves the camera alone; only "Show all tours" re-fits.
export async function redrawAllRoutesInPlace() {
  const { pointSets, loaded } = await loadAllPointSets();
  if (isCardOpen()) drawAroundCard();
  if (isCardOpen() || isMapTaken()) return;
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
  const openBefore = openCardId();
  const requested = selectionKey(state.selectedIds);
  const loaded = await loadMapData();
  if (isMapTaken() || isCardOpenedSince(openBefore)) return;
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
