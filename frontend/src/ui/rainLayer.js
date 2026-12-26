// The rain on the map, below the lines and numbers of the trip, and the rider on top of all.
import { paintLevels } from '../lib/rainPixels.js';
import { createTextSpan } from './dom.js';
import { map } from './map.js';

const L = window.L;

const PANE = 'rain';
/** The marker of a selected stop is at 2000 (tripPins.js). */
const ABOVE_ALL = 4000;

const canvas = document.createElement('canvas');
const label = createTextSpan('rain-rider-label', '');

let overlay;
let rider;

function createRider() {
  const face = createTextSpan('rain-rider', '');
  face.dataset.testid = 'rain-rider';
  face.append(label);
  return L.marker([0, 0], {
    icon: L.divIcon({ className: 'rain-rider-marker', html: face, iconSize: [0, 0] }),
    // The words of the slider say where it is.
    keyboard: false,
    interactive: false,
    zIndexOffset: ABOVE_ALL,
  });
}

/** In place of the one before. @param {{ levels: Uint8Array, section: import('../lib/rainSection.js').Section }} picture */
export function showPicture({ levels, section }) {
  const { width, height, south, west, north, east } = section;
  Object.assign(canvas, { width, height });
  const context = canvas.getContext('2d');
  const image = context.createImageData(width, height);
  paintLevels(levels, image.data);
  context.putImageData(image, 0, 0);
  if (!map.getPane(PANE)) map.createPane(PANE);
  const bounds = L.latLngBounds([south, west], [north, east]);
  // Takes any element, not only an SVG.
  overlay ??= L.svgOverlay(canvas, bounds, { pane: PANE });
  overlay.setBounds(bounds);
  overlay.addTo(map);
}

export const hidePicture = () => overlay?.remove();

/** @param {{ place: import('../lib/earthDistance.js').Position, text: string }} rider */
export function showRider({ place: { lat, lon }, text }) {
  rider ??= createRider();
  rider.setLatLng([lat, lon]).addTo(map);
  label.textContent = text;
}

/** Takes it all off the map, and frees the memory of the picture. */
export function clearRain() {
  hidePicture();
  rider?.remove();
  Object.assign(canvas, { width: 0, height: 0 });
}
