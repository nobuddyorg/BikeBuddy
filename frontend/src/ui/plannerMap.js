import * as i18n from './i18n.js';
import { state } from './state.js';
import { map } from './map.js';

const t = i18n.t;
const L = window.L;

const STOP_SIZE_PX = 28;

let stopLayer = null;
let routeLine = null;

function stopIcon(index) {
  const badge = document.createElement('span');
  badge.textContent = String(index + 1);
  return L.divIcon({
    className: 'planner-pin',
    html: badge,
    iconSize: [STOP_SIZE_PX, STOP_SIZE_PX],
    iconAnchor: [STOP_SIZE_PX / 2, STOP_SIZE_PX / 2],
  });
}

function createStopMarker({ stop, index, label, onMoved }) {
  const { key, params } = label;
  const marker = L.marker([stop.lat, stop.lon], {
    icon: stopIcon(index),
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

/** @param {{ stop: { lat: number, lon: number }, label: { key: string, params: object } }[]} stops */
export function drawStops(stops, onMoved) {
  stopLayer?.remove();
  stopLayer = L.layerGroup(
    stops.map(({ stop, label }, index) => createStopMarker({ stop, index, label, onMoved })),
  ).addTo(map);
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

export function clearPlannerMap() {
  stopLayer?.remove();
  routeLine?.remove();
  delete map.getContainer().dataset.plannedPoints;
}
