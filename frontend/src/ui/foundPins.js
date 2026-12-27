// What a dialog of the trip has found, as pins for as long as it lists them: these dialogs stand beside the map.
import { createTextSpan } from './dom.js';
import { map, whenCameraFree } from './map.js';

const L = window.L;

// As in trip-dialogs.css; below it the dialog covers the map.
const isBesideMap = window.matchMedia('(min-width: 1100px)');
// Above the pins of the trip.
const ABOVE_TRIP = 3000;
const PADDING_PX = 48;

const pins = L.layerGroup().addTo(map);

/** @typedef {{ name?: string, lat: number, lon: number }} Found */

/** @param {Found} place */
function createPin({ name = '', lat, lon }) {
  const face = document.createElement('span');
  face.className = 'trip-pin trip-pin-found';
  face.dataset.testid = 'trip-pin-found';
  face.dataset.selected = 'false';
  if (name) face.append(createTextSpan('trip-pin-label', name));
  const marker = L.marker([lat, lon], {
    icon: L.divIcon({ className: 'trip-pin-marker', html: face, iconSize: [0, 0] }),
    keyboard: false,
    interactive: false,
    title: name,
    zIndexOffset: ABOVE_TRIP,
  }).addTo(pins);
  return {
    lift(isLifted) {
      face.dataset.selected = String(isLifted);
      marker.setZIndexOffset(isLifted ? 2 * ABOVE_TRIP : ABOVE_TRIP);
    },
  };
}

/** The mouse or the focus on what the list says of a place shows which pin it is. */
function liftWith(row, { lift }) {
  for (const [event, isLifted] of /** @type {const} */ ([
    ['pointerenter', true],
    ['focusin', true],
    ['pointerleave', false],
    ['focusout', false],
  ])) {
    row.addEventListener(event, () => lift(isLifted));
  }
}

function bringIntoView(places) {
  const bounds = L.latLngBounds(places.map(({ lat, lon }) => [lat, lon]));
  if (map.getBounds().contains(bounds)) return;
  whenCameraFree((moveOptions) =>
    map.fitBounds(bounds, {
      padding: [PADDING_PX, PADDING_PX],
      maxZoom: map.getZoom(),
      ...moveOptions,
    }),
  );
}

/**
 * In place of those before.
 *
 * @param {Found[]} places @param {Iterable<Element>} [rows] what the list says of each, in the same order
 */
export function showFound(places, rows = []) {
  clearFound();
  if (!isBesideMap.matches || places.length === 0) return;
  const drawn = places.map(createPin);
  [...rows].forEach((row, index) => liftWith(row, drawn[index]));
  bringIntoView(places);
}

export const clearFound = () => pins.clearLayers();
