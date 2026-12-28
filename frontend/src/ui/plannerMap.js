import { crowdedSpots } from '../lib/lineDiscs.js';
import { roadMarks } from '../lib/roadMarks.js';
import { insertionIndex } from '../lib/routeSection.js';
import { state } from './state.js';
import { map, positionOf, whenCameraFree } from './map.js';
import { clearRoadBands, createRoadSign, drawRoadBands, roadSignName } from './roadBands.js';
import { ALL_TOURS_PADDING_PX, fitToPoints } from './routes.js';

const L = window.L;

const STOP_SIZE_PX = 26;
// A town with the roads around it.
const SINGLE_STOP_ZOOM = 12;
// A finger's worth around the line.
const ROUTE_TOLERANCE_PX = 16;

// Of the line's own opacity: still a guide for the next stop, no longer the answer.
const OUTDATED_OPACITY = 0.35;

// Closer to a stop or to each other, there is no sign until the map is closer.
const SIGN_ROOM_PX = 30;
// Below the stops, which are dragged.
const SIGN_Z_OFFSET = -1000;
// Above every other pin.
const POINTED_Z_OFFSET = 1000;

let stopLayer = null;
// One for each stop, in the order of the list.
let pins = [];
let routeLine = null;
/** The ferries and toll roads of the route, and the sign of each. */
let shownMarks = [];
let signs = [];

function stopIcon({ index, selected }) {
  const badge = document.createElement('span');
  badge.textContent = String(index + 1);
  return L.divIcon({
    className: selected ? 'planner-pin selected' : 'planner-pin',
    html: badge,
    iconSize: [STOP_SIZE_PX, STOP_SIZE_PX],
    iconAnchor: [STOP_SIZE_PX / 2, STOP_SIZE_PX / 2],
  });
}

function createStopMarker({ stop, index, title, selected, onMoved, onTapped, onPointed }) {
  const marker = L.marker([stop.lat, stop.lon], {
    icon: stopIcon({ index, selected }),
    draggable: true,
    // The list moves and removes stops for keyboard users.
    keyboard: false,
    title,
  });
  // Leaflet builds the marker element on add, so the hook is set there.
  marker.on('add', () => {
    marker.getElement().dataset.testid = 'planner-pin';
  });
  // Listened to here, it is no tap on the map as well.
  marker.on('click', (event) => onTapped(index, event));
  marker.on('mouseover', () => onPointed?.(index, true));
  marker.on('mouseout', () => onPointed?.(index, false));
  marker.on('dragend', () => onMoved(index, positionOf(marker.getLatLng())));
  return marker;
}

/**
 * @param {{ stops: { stop: { lat: number, lon: number }, title: string }[], selectedIndex: number,
 *   onMoved: Function, onTapped: Function, onPointed?: Function }} drawn
 */
export function drawStops({ stops, selectedIndex, ...actions }) {
  stopLayer?.remove();
  pins = stops.map(({ stop, title }, index) =>
    createStopMarker({ stop, index, title, selected: index === selectedIndex, ...actions }),
  );
  stopLayer = L.layerGroup(pins).addTo(map);
}

/** @param {number} index @param {boolean} isPointed */
export function markPin(index, isPointed) {
  const pin = pins[index];
  // A list that closes under the pointer has none any more.
  if (!pin) return;
  pin.getElement().classList.toggle('pointed', isPointed);
  pin.setZIndexOffset(isPointed ? POINTED_Z_OFFSET : 0);
}

/** A name can arrive late. @param {string[]} titles */
export function showPinTitles(titles) {
  titles.forEach((title, index) => (pins[index].getElement().title = title));
}

/** Only as far as needed: a stop in view stays where it is. */
export function showStopOnMap({ lat, lon }) {
  if (map.getBounds().contains([lat, lon])) return;
  whenCameraFree((moveOptions) => map.panTo([lat, lon], moveOptions));
}

/** Where in the list a stop tapped here belongs. */
export function insertionIndexAt(position, { stops, route }) {
  const onScreen = (place) => map.latLngToContainerPoint(place);
  return insertionIndex({
    line: (route?.points ?? []).map(onScreen),
    stops: stops.map(({ lat, lon }) => onScreen([lat, lon])),
    tap: onScreen(position),
    tolerancePx: ROUTE_TOLERANCE_PX,
  });
}

/** Moves the map to a lone point, or so that all are in view. */
export function showPoints(points) {
  if (points.length > 1) {
    fitToPoints([points], ALL_TOURS_PADDING_PX);
    return;
  }
  whenCameraFree((moveOptions) => map.setView(points[0], SINGLE_STOP_ZOOM, moveOptions));
}

function createSignMarker({ kind, middle: { lat, lon } }) {
  return L.marker([lat, lon], {
    icon: L.divIcon({
      className: 'planner-road-sign',
      html: createRoadSign(kind),
      iconSize: [STOP_SIZE_PX, STOP_SIZE_PX],
    }),
    keyboard: false,
    interactive: false,
    title: roadSignName(kind),
    zIndexOffset: SIGN_Z_OFFSET,
  });
}

// How much room there is depends on the zoom.
function hideCrowdedSigns() {
  const onScreen = (marker) => map.latLngToLayerPoint(marker.getLatLng());
  const crowded = crowdedSpots({
    spots: signs.map(onScreen),
    taken: pins.map(onScreen),
    room: SIGN_ROOM_PX,
  });
  signs.forEach((sign, index) => sign.getElement().classList.toggle('hidden', crowded[index]));
}
map.on('zoomend', hideCrowdedSigns);

function clearRoadMarks() {
  // The bands may be those of a trip by now.
  if (shownMarks.length > 0) clearRoadBands();
  signs.forEach((sign) => sign.remove());
  signs = [];
  shownMarks = [];
}

/** @param {{ points: [number, number][] } & Record<string, any>} route without points for none */
export function drawPlannedRoute({ points, ...route }) {
  clearRoadMarks();
  shownMarks = roadMarks({ points, ...route });
  drawRoadBands(shownMarks);
  signs = shownMarks.map((mark) => createSignMarker(mark).addTo(map));
  hideCrowdedSigns();
  routeLine?.remove();
  routeLine = L.polyline(points, {
    ...state.lineStyle,
    interactive: false,
  }).addTo(map);
  // A line on the canvas renderer leaves no element behind, so a test counts its points here.
  map.getContainer().dataset.plannedPoints = String(points.length);
}

/** The place on the line nearest to a point of the map, or null further away. */
export function placeOnLine(containerPoint, tolerancePx) {
  const nearest = routeLine?.closestLayerPoint(map.containerPointToLayerPoint(containerPoint));
  return nearest?.distance <= tolerancePx ? map.layerPointToLatLng(nearest) : null;
}

/** While its successor is calculated. */
export function fadePlannedRoute() {
  routeLine?.setStyle({ opacity: state.lineStyle.opacity * OUTDATED_OPACITY });
  drawRoadBands(shownMarks.map((mark) => ({ ...mark, isDimmed: true })));
}

/** Keeps the tapped place under the finger, as Leaflet's own double-tap zoom does. */
export function zoomInAt(position) {
  whenCameraFree((moveOptions) => map.setZoomAround(position, map.getZoom() + 1, moveOptions));
}

export function clearPlannerMap() {
  stopLayer?.remove();
  pins = [];
  clearRoadMarks();
  routeLine?.remove();
  routeLine = null;
  delete map.getContainer().dataset.plannedPoints;
}
