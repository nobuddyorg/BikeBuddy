// Which line of the map a tap means, or the keyboard at the map's centre: the one in reach, or what
// the rider then chooses from several.
import { formatDate, formatDistance } from '../lib/format.js';
import { linesNear, sectionsOf } from '../lib/linePicking.js';
import * as i18n from './i18n.js';
import { linesHereButton } from './collectionDom.js';
import { setVisible } from './dom.js';
import { map, MOUSE_MARGIN_PX } from './map.js';
import { state } from './state.js';
import { toast } from './toast.js';

const t = i18n.t;

// Beside the line, as MOUSE_MARGIN_PX.
const FINGER_MARGIN_PX = 20;
// How long a second tap may follow the first.
const DOUBLE_TAP_MS = 300;

/**
 * @typedef {{ id: string, x: number, y: number }} Choice a line, and where in the window it was picked
 * @typedef {{ id: string, name: string, meta: string, colour?: string, number?: number }} Entry
 * @typedef {{
 *   lines: () => { id: string, parts: [number, number][][] }[],
 *   weight: () => number,
 *   entry: (id: string) => Entry,
 *   onPick: (choice: Choice) => void,
 *   onMiss: (place: { lat: number, lng: number }) => void,
 * }} Offer `onMiss` hears where on the map no line was in reach
 */

/** @type {Offer} */
export const NO_LINES = {
  lines: () => [],
  weight: () => 0,
  entry: tourEntry,
  onPick: () => {},
  onMiss: () => {},
};
let offer = NO_LINES;
let waitingTap;
let closeChooser = () => {};

/** Whoever draws lines says so with every drawing: a tap is about the last that did. @param {Offer} offered */
export function offerLines(offered) {
  // Asked about lines that are gone, as after Back, the rider would choose one of nobody's.
  clearTimeout(waitingTap);
  closeChooser();
  offer = offered;
  setVisible(linesHereButton, offered.lines().length > 0);
}

/** What the chooser says about a tour. @param {string} id @returns {Entry} */
export function tourEntry(id) {
  const { name = '', createdAt, distance } = state.tours.find((tour) => tour.id === id) ?? {};
  const locale = i18n.intlLocale();
  const meta = t('sidebar.tourItemMeta', {
    date: formatDate(createdAt, locale),
    distance: formatDistance(distance, locale),
  });
  return { id, name, meta };
}

function rememberFor(make) {
  const made = new WeakMap();
  return (part) => {
    if (!made.has(part)) made.set(part, make(part));
    return made.get(part);
  };
}

/** The points in units that no zoom changes, once for each part of a line. */
export const worldPoints = rememberFor((part) => part.map((place) => map.project(place, 0)));
const worldSections = rememberFor((part) => sectionsOf(worldPoints(part)));

/** How many pixels a step of 1 between two world points is now. */
export const pxPerWorldUnit = () => map.getZoomScale(map.getZoom(), 0);

const linesAt = ({ place, marginPx }) =>
  linesNear({
    lines: offer
      .lines()
      .map(({ id, parts }) => ({ id, sections: parts.flatMap((part) => worldSections(part)) })),
    point: map.project(place, 0),
    reachPx: marginPx + offer.weight() / 2,
    pxPerUnit: pxPerWorldUnit(),
  });

/** The line under the mouse, or whose number is, '' for none. @param {PointerEvent} event */
export function lineAt(event) {
  const target = /** @type {Element} */ (event.target);
  const number = /** @type {HTMLElement | null} */ (target.closest('[data-line-id]'));
  if (number) return number.dataset.lineId;
  const place = map.mouseEventToLatLng(event);
  return linesAt({ place, marginPx: MOUSE_MARGIN_PX })[0]?.id ?? '';
}

/** For what must not happen when the tap turns out to be the first of a double tap, which zooms. */
export function unlessDoubleTap(action) {
  clearTimeout(waitingTap);
  waitingTap = setTimeout(action, DOUBLE_TAP_MS);
}
map.on('dblclick', () => clearTimeout(waitingTap));

async function choose({ hits, at, inWindow }) {
  const offered = offer;
  const { entry, onPick } = offered;
  const { closeLineChooser, openLineChooser } = await import('./lineChooser.js');
  if (offered !== offer) return;
  closeChooser = closeLineChooser;
  openLineChooser({
    entries: hits.map(({ id }) => entry(id)),
    at,
    onChoose: (id) => onPick({ id, ...inWindow }),
  });
}

let marginPx = MOUSE_MARGIN_PX;
map.getContainer().addEventListener('pointerdown', ({ pointerType }) => {
  marginPx = pointerType === 'touch' ? FINGER_MARGIN_PX : MOUSE_MARGIN_PX;
});

// A pin or a number keeps its tap to itself, so it comes before every line.
map.on('click', ({ latlng, containerPoint, originalEvent }) => {
  clearTimeout(waitingTap);
  const hits = linesAt({ place: latlng, marginPx });
  const inWindow = { x: originalEvent.clientX, y: originalEvent.clientY };
  if (hits.length === 1) offer.onPick({ id: hits[0].id, ...inWindow });
  else if (hits.length === 0) unlessDoubleTap(() => offer.onMiss(latlng));
  else unlessDoubleTap(() => choose({ hits, at: containerPoint, inWindow }));
});

// Without a pointer no line can be tapped: this picks one in the middle of the map.
linesHereButton.addEventListener('click', () => {
  const hits = linesAt({ place: map.getCenter(), marginPx: FINGER_MARGIN_PX });
  const at = map.getSize().divideBy(2);
  const { left, top } = map.getContainer().getBoundingClientRect();
  const inWindow = { x: left + at.x, y: top + at.y };
  if (hits.length === 0) toast(t('map.noLineHere'));
  else if (hits.length === 1) offer.onPick({ id: hits[0].id, ...inWindow });
  else choose({ hits, at, inWindow });
});
