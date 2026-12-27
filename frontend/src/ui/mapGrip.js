// The grip below a phone's map: a drag, a tap or the arrow keys give the map more of the screen, or the list.
import {
  MAP_SIZES,
  mapSizeAfterKey,
  nearestMapSize,
  nextMapSize,
  startMapSize,
  TALL_SIZES,
} from '../lib/mapSizes.js';
import * as i18n from './i18n.js';
import { mapContainer, mapGrip } from './dom.js';
import { whenLayoutChanges } from './map.js';
import { keepFit } from './routes.js';

const STORAGE_KEY = 'bikebuddy-map-size';
// Less is a tap with an unsteady finger.
const DRAG_FROM_PX = 6;

const LABEL_KEYS = { small: 'map.sizeSmall', normal: 'map.sizeNormal', large: 'map.sizeLarge' };

const { dataset } = document.documentElement;

/** @type {{ startY: number, height: number, isMoving: boolean, refit: () => void } | undefined} */
let drag;
let hasJustDragged = false;

/** The rider's own size, while the map has to be tall. @type {string | undefined} */
let ownSize;

const sizes = () => (ownSize ? TALL_SIZES : MAP_SIZES);
const choice = () => ({ size: dataset.mapSize, sizes: sizes() });

function apply(size) {
  mapContainer.style.height = '';
  dataset.mapSize = size;
  mapGrip.dataset.i18nAriaLabel = LABEL_KEYS[size];
  mapGrip.setAttribute('aria-label', i18n.t(LABEL_KEYS[size]));
}

function choose(size, refit = keepFit()) {
  apply(size);
  refit();
  if (ownSize) return;
  try {
    localStorage.setItem(STORAGE_KEY, size);
  } catch {
    // Kept for this visit only.
  }
}

/** Each as it is in this window, with what is on the map now. */
function heightsOfSizes() {
  return sizes().map((size) => {
    apply(size);
    return [size, mapContainer.offsetHeight];
  });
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
  // Of the map alone: a changed property of the root would restyle the whole page at each move.
  if (drag.isMoving) mapContainer.style.height = `${Math.max(0, drag.height + movedPx)}px`;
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
  if (!hasJustDragged) choose(nextMapSize(choice()));
  hasJustDragged = false;
}

function pressKey(event) {
  const size = mapSizeAfterKey(choice(), event.key);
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

/** For what lies on the map and needs its height. The size chosen meanwhile is not kept. */
export function keepMapTall() {
  if (ownSize) return;
  ownSize = dataset.mapSize;
  if (!TALL_SIZES.includes(ownSize)) apply('normal');
}

/** Back to the rider's own size. */
export function freeMapHeight() {
  if (!ownSize) return;
  const refit = keepFit();
  apply(ownSize);
  ownSize = undefined;
  refit();
}

const applyStartSize = () =>
  apply(startMapSize({ stored: keptSize(), windowHeight: window.innerHeight }));

export function setupMapGrip() {
  applyStartSize();
  // What was right for a phone held sideways leaves the map low on an upright one.
  whenLayoutChanges(() => {
    if (!ownSize) applyStartSize();
  });
  mapGrip.addEventListener('pointerdown', begin);
  mapGrip.addEventListener('pointermove', move);
  mapGrip.addEventListener('pointerup', end);
  mapGrip.addEventListener('pointercancel', end);
  mapGrip.addEventListener('click', press);
  mapGrip.addEventListener('keydown', pressKey);
}
