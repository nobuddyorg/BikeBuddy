import { insertionIndex } from '../lib/routeSection.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import { map, whenCameraFree } from './map.js';
import { ALL_TOURS_PADDING_PX, fitToPoints } from './routes.js';

const t = i18n.t;
const L = window.L;

const STOP_SIZE_PX = 28;
// A town with the roads around it.
const SINGLE_STOP_ZOOM = 12;
// A finger's worth around the line.
const ROUTE_TOLERANCE_PX = 16;

// Of the line's own opacity: still a guide for the next stop, no longer the answer.
const OUTDATED_OPACITY = 0.35;

let stopLayer = null;
let routeLine = null;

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

function createStopMarker({ stop, index, label, selected, onMoved }) {
  const { key, params } = label;
  const marker = L.marker([stop.lat, stop.lon], {
    icon: stopIcon({ index, selected }),
    draggable: true,
    // The list moves and removes stops for keyboard users.
    keyboard: false,
    title: t(key, params),
  });
  // Leaflet builds the marker element on add, so the hook is set there.
  marker.on('add', () => {
    marker.getElement().dataset.testid = 'planner-pin';
  });
  marker.on('dragend', () => onMoved(index, toStop(marker.getLatLng())));
  return marker;
}

/** A map dragged across the date line gives longitudes past 180, which the API refuses. */
export function toStop(position) {
  const { lat, lng } = position.wrap();
  return { lat, lon: lng };
}

/**
 * @param {{ stops: { stop: { lat: number, lon: number }, label: { key: string, params: object } }[],
 *   selectedIndex: number, onMoved: Function }} drawn
 */
export function drawStops({ stops, selectedIndex, onMoved }) {
  stopLayer?.remove();
  stopLayer = L.layerGroup(
    stops.map(({ stop, label }, index) =>
      createStopMarker({ stop, index, label, selected: index === selectedIndex, onMoved }),
    ),
  ).addTo(map);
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

export function drawPlannedRoute(points) {
  routeLine?.remove();
  routeLine = L.polyline(points, {
    ...state.lineStyle,
    interactive: false,
  }).addTo(map);
  // A line on the canvas renderer leaves no element behind, so a test counts its points here.
  map.getContainer().dataset.plannedPoints = String(points.length);
}

/** While its successor is calculated. */
export function fadePlannedRoute() {
  routeLine?.setStyle({ opacity: state.lineStyle.opacity * OUTDATED_OPACITY });
}

/** Keeps the tapped place under the finger, as Leaflet's own double-tap zoom does. */
export function zoomInAt(position) {
  whenCameraFree((moveOptions) => map.setZoomAround(position, map.getZoom() + 1, moveOptions));
}

export function clearPlannerMap() {
  stopLayer?.remove();
  routeLine?.remove();
  routeLine = null;
  delete map.getContainer().dataset.plannedPoints;
}
