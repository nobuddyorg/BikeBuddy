// The grip below a phone's map: a drag, a tap or the arrow keys give the map more of the screen, or the list.
import {
  asMapSize,
  MAP_SIZES,
  mapSizeAfterKey,
  nearestMapSize,
  nextMapSize,
} from '../lib/mapSizes.js';
import * as i18n from './i18n.js';
import { mapContainer, mapGrip } from './dom.js';
import { keepFit } from './routes.js';

const STORAGE_KEY = 'bikebuddy-map-size';
// Less is a tap with an unsteady finger.
const DRAG_FROM_PX = 6;

const LABEL_KEYS = { small: 'map.sizeSmall', normal: 'map.sizeNormal', large: 'map.sizeLarge' };

const { style, dataset } = document.documentElement;
const setHeight = (height) => style.setProperty('--chosen-map-height', height);

/** @type {{ startY: number, height: number, isMoving: boolean, refit: () => void } | undefined} */
let drag;
let hasJustDragged = false;

const currentSize = () => asMapSize(dataset.mapSize);

function apply(size) {
  style.removeProperty('--chosen-map-height');
  dataset.mapSize = size;
  mapGrip.dataset.i18nAriaLabel = LABEL_KEYS[size];
  mapGrip.setAttribute('aria-label', i18n.t(LABEL_KEYS[size]));
}

function choose(size, refit = keepFit()) {
  apply(size);
  refit();
  try {
    localStorage.setItem(STORAGE_KEY, size);
  } catch {
    // Kept for this visit only.
  }
}

/** Each as it is in this window, with what is on the map now. */
function heightsOfSizes() {
  return Object.fromEntries(
    MAP_SIZES.map((size) => {
      apply(size);
      return [size, mapContainer.offsetHeight];
    }),
  );
}

function begin({ clientY, pointerId, isPrimary, button }) {
  if (!isPrimary || button !== 0) return;
  hasJustDragged = false;
  mapGrip.setPointerCapture(pointerId);
  drag = {
    startY: clientY,
    height: mapContainer.offsetHeight,
    isMoving: false,
    refit: keepFit(),
  };
}

function move({ clientY }) {
  if (!drag) return;
  const movedPx = clientY - drag.startY;
  drag.isMoving ||= Math.abs(movedPx) >= DRAG_FROM_PX;
  if (drag.isMoving) setHeight(`${Math.max(0, drag.height + movedPx)}px`);
}

function end() {
  if (!drag) return;
  const { isMoving, refit } = drag;
  drag = undefined;
  if (!isMoving) return;
  hasJustDragged = true;
  const height = mapContainer.offsetHeight;
  choose(nearestMapSize(height, heightsOfSizes()), refit);
}

function press() {
  // The browser sends a click after a drag as well.
  if (!hasJustDragged) choose(nextMapSize(currentSize()));
  hasJustDragged = false;
}

function pressKey(event) {
  const size = mapSizeAfterKey(currentSize(), event.key);
  if (!size) return;
  event.preventDefault();
  choose(size);
}

function keptSize() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setupMapGrip() {
  apply(asMapSize(keptSize()));
  mapGrip.addEventListener('pointerdown', begin);
  mapGrip.addEventListener('pointermove', move);
  mapGrip.addEventListener('pointerup', end);
  mapGrip.addEventListener('pointercancel', end);
  mapGrip.addEventListener('click', press);
  mapGrip.addEventListener('keydown', pressKey);
}
