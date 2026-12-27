// Several lines on the map, each in its own colour and with its number, of which one can be selected.
import { discSpots, spreadDiscs } from '../lib/lineDiscs.js';
import { createLineDisc } from './lineDisc.js';
import {
  NO_LINES,
  offerLines,
  pxPerWorldUnit,
  tourEntry,
  unlessDoubleTap,
  worldPoints,
} from './linePicker.js';
import { announce, LINE_SELECTED } from './events.js';
import { map, whenCameraFree } from './map.js';
import { currentOpenModal } from './modal.js';
import { clearRouteLayer, openCardId } from './routes.js';

const L = window.L;

export const LINE_WEIGHT = 5;
const SELECTED_WEIGHT = 1.5 * LINE_WEIGHT;
export const CASING_PX = 2;
const DIMMED_OPACITY = 0.35;
const DASH = '12 7';
const SELECTED_PADDING_PX = 48;
// Not a road yet: from place to place as the crow flies.
const DOTS = '1 11';
// Planned, not ridden; in pairs where the colour comes a second time.
const PLANNED_DOTS = '1 9';
const PLANNED_PAIRS = '1 9 1 19';
// Between the middles of two numbers, so that neither touches the other.
const DISC_ROOM_PX = 30;

/**
 * @typedef {{
 *   id: string, parts: [number, number][][], colour: string, dashed: boolean, number?: number,
 *   label: string, meta?: string, isPlanned?: boolean, draft?: 'old' | 'straight',
 *   ridden?: [number, number][][],
 * }} MapLine `parts` as routePointSets answers them: between two of them nothing was ridden. A line
 *   without points has none. `number` is left out where nothing beside the map says it as well. `meta` is
 *   for the chooser, which else looks for a tour with this id.
 *   `draft` for a route that is being calculated: what it was, or straight from place to place.
 *   `isPlanned` is dotted, with a ring round its number until `ridden` says what became of it, which is
 *   drawn over it as one line with it.
 */

/** What is drawn of each line, by its id. */
let drawn = new Map();
let layer = null;
let selectedId = '';
// The rider sees the line where the finger is, so the map stays there.
let tappedId = '';
const NOBODY = { onSelect: () => {}, onMenu: () => {}, onMiss: () => {} };
let listeners = NOBODY;
// The map goes no closer than this to show a line; 0 for no closer than it is.
let closestZoom = 0;
/** Where something else is on the map that no number should cover. */
let keptFree = [];

// Lines on the canvas leave no element behind, so a test reads them here.
function recordLines() {
  const { dataset } = map.getContainer();
  dataset.lines = String(drawn.size);
  dataset.selectedLine = selectedId;
  dataset.plannedLines = String(
    [...drawn.values()].filter(({ line }) => isOnlyPlanned(line)).length,
  );
  dataset.riddenLines = String([...drawn.values()].filter(({ line }) => line.ridden).length);
  // Those without a route: 'old', 'straight' or both.
  dataset.drafts = [...drawn.values()]
    .map(({ line: { draft = '' } }) => draft)
    .join(' ')
    .trim();
}

function pick({ id, x, y }) {
  if (id === selectedId) {
    unlessDoubleTap(() => listeners.onMenu({ id, x, y }));
    return;
  }
  tappedId = id;
  listeners.onSelect(id);
}

const allParts = ({ parts, ridden = [] }) => [...parts, ...ridden];

const letGo = () => listeners.onSelect('');

const selectableLines = {
  lines: () => [...drawn].map(([id, { line }]) => ({ id, parts: allParts(line) })),
  weight: () => LINE_WEIGHT,
  entry: (id) => {
    const { colour, number, label, meta } = drawn.get(id).line;
    const isPlanned = isOnlyPlanned(drawn.get(id).line);
    return {
      ...tourEntry(id),
      name: label,
      colour,
      number,
      isPlanned,
      ...(meta !== undefined && { meta }),
    };
  },
  onPick: pick,
  onMiss: (place) => listeners.onMiss(place),
};

export function strokeOf({ dashed, isPlanned, draft }) {
  if (draft === 'straight') return { dashArray: DOTS, lineCap: 'round' };
  if (isPlanned) return { dashArray: dashed ? PLANNED_PAIRS : PLANNED_DOTS, lineCap: 'round' };
  return dashed ? { dashArray: DASH, lineCap: 'butt' } : {};
}

/** Nothing became of it yet. */
const isOnlyPlanned = ({ isPlanned = false, ridden }) => isPlanned && !ridden;

/** The white edge sets a line apart from the map, and from a line it crosses. */
function drawStrokes(line) {
  const { parts, colour, ridden = [] } = line;
  const casing = L.polyline(allParts(line), { color: '#fff', interactive: false });
  const stroke = L.polyline(parts, { color: colour, ...strokeOf(line) });
  return { casing, stroke, ride: L.polyline(ridden, { color: colour }) };
}

function drawDisc({ line, spots }) {
  const { id, number, colour, label } = line;
  const disc = L.marker(map.unproject(spots[0], 0), {
    icon: L.divIcon({
      className: 'line-disc-marker',
      html: createLineDisc({ number, colour, isPlanned: isOnlyPlanned(line) }),
      iconSize: [0, 0],
    }),
    // The list has every line for the keyboard.
    keyboard: false,
    title: label,
  });
  disc.on('click', ({ originalEvent: { clientX: x, clientY: y } }) => pick({ id, x, y }));
  return disc;
}

function drawLine(line) {
  const spots = discSpots(line.parts.map((part) => worldPoints(part)));
  return {
    line,
    spots,
    ...drawStrokes(line),
    // A tour without points has no place for its number either.
    discs: line.number && spots.length > 0 ? [drawDisc({ line, spots })] : [],
  };
}

// Where a number has room depends on the zoom.
function placeDiscs() {
  const numbered = [...drawn.values()].filter(({ discs }) => discs.length > 0);
  const places = spreadDiscs({
    spots: numbered.map(({ spots }) => spots),
    room: DISC_ROOM_PX / pxPerWorldUnit(),
    keepFree: keptFree,
  });
  numbered.forEach(({ discs: [disc] }, index) => {
    const { place, isCrowded } = places[index];
    disc.setLatLng(map.unproject(place, 0));
    disc.getElement().classList.toggle('crowded', isCrowded);
  });
}
map.on('zoomend', placeDiscs);

const toWorld = (place) => map.project(place, 0);

/** Moves the numbers away from these places where their lines allow it. @param {[number, number][]} places */
export function keepNumbersFrom(places) {
  keptFree = places.map(toWorld);
  placeDiscs();
}

/** Where the numbers are that can be seen, in the unit of `worldPoints`. */
export const numberPlaces = () =>
  [...drawn.values()].flatMap(({ discs }) =>
    discs
      .filter((disc) => !disc.getElement().classList.contains('crowded'))
      .map((disc) => toWorld(disc.getLatLng())),
  );

function styleLine({ line, casing, stroke, ride, discs }, { selected, dimmed }) {
  const weight = selected ? SELECTED_WEIGHT : LINE_WEIGHT;
  const opacity = dimmed || line.draft === 'old' ? DIMMED_OPACITY : 1;
  // Dots on a white band would look like a road.
  const casingOpacity = line.draft === 'straight' ? 0 : opacity;
  casing.setStyle({ weight: weight + 2 * CASING_PX, opacity: casingOpacity });
  stroke.setStyle({ weight, opacity });
  ride.setStyle({ weight, opacity });
  for (const disc of discs) {
    const { classList } = disc.getElement();
    classList.toggle('selected', selected);
    classList.toggle('dimmed', dimmed);
    disc.setZIndexOffset(selected ? 1000 : 0);
  }
  if (!selected) return;
  casing.bringToFront();
  stroke.bringToFront();
  ride.bringToFront();
}

const SELECTED_PADDING = L.point(SELECTED_PADDING_PX, SELECTED_PADDING_PX);

/** How close the map goes for a line: from row to row it would jump in and out if it always went. */
function zoomFor(bounds) {
  const fitting = map.getBoundsZoom(bounds, false, SELECTED_PADDING.multiplyBy(2));
  return Math.max(map.getZoom(), Math.min(closestZoom, fitting));
}

function bringIntoView(points) {
  const bounds = L.latLngBounds(points);
  if (map.getBounds().contains(bounds) && zoomFor(bounds) <= map.getZoom()) return;
  whenCameraFree((moveOptions) => {
    map.invalidateSize();
    map.fitBounds(bounds, {
      padding: SELECTED_PADDING,
      maxZoom: zoomFor(bounds),
      ...moveOptions,
    });
  });
}

/** Takes the lines off the map; whoever had the map before draws again. */
export function hideLines() {
  if (layer) {
    map.removeLayer(layer);
    offerLines(NO_LINES);
  }
  layer = null;
  drawn = new Map();
  selectedId = '';
  keptFree = [];
  // A tap may still wait for a second one, or the chooser for an answer.
  listeners = NOBODY;
  recordLines();
}

/** Selects without moving the map, as for a tap on what lies on this line. @param {string} id */
export function liftLine(id) {
  selectedId = drawn.has(id) ? id : '';
  for (const [lineId, line] of drawn) {
    const selected = lineId === selectedId;
    styleLine(line, { selected, dimmed: selectedId !== '' && !selected });
  }
  tappedId = '';
  recordLines();
  announce(LINE_SELECTED);
}

/** Which one is selected, '' for none. */
export const selectedLine = () => selectedId;

/**
 * Selects as the list does: lifts this line, dims the others, and moves the map only if the line is
 * not fully in view or too small in it, and not at all after a tap on it. '' lets go. Calls neither
 * `onSelect` nor `onMenu`.
 *
 * @param {string} id
 */
export function selectLine(id) {
  const isTapped = id === tappedId;
  liftLine(id);
  if (selectedId && !isTapped) bringIntoView(allParts(drawn.get(id).line).flat());
}

const lookOf = (line) =>
  JSON.stringify({ ...line, parts: undefined, ridden: undefined, meta: undefined });

const isSamePart = (one, other) =>
  one === other ||
  (one.length === other.length &&
    one.every(([lat, lon], index) => lat === other[index][0] && lon === other[index][1]));

/** Whether a line can stay as it is drawn. @param {MapLine} one @param {MapLine} other */
const looksSame = (one, other) =>
  lookOf(one) === lookOf(other) &&
  one.parts.length === other.parts.length &&
  one.ridden?.length === other.ridden?.length &&
  allParts(one).every((part, index) => isSamePart(part, allParts(other)[index]));

/** Draws what is new, and leaves alone what is there: a tap or the chooser may be about it. */
function updateDrawn(lines) {
  const before = drawn;
  drawn = new Map(
    lines
      .filter(({ parts }) => parts.length > 0)
      .map((line) => {
        const known = before.get(line.id);
        return [
          line.id,
          known && looksSame(known.line, line) ? { ...known, line } : drawLine(line),
        ];
      }),
  );
  const layersOf = ({ casing, stroke, ride, discs }) => [casing, stroke, ride, ...discs];
  const shown = new Set([...drawn.values()].flatMap(layersOf));
  for (const old of [...before.values()].flatMap(layersOf)) {
    if (!shown.has(old)) layer.removeLayer(old);
  }
  for (const added of shown) if (!layer.hasLayer(added)) layer.addLayer(added);
}

/**
 * Draws these lines in place of all others, one of them selected: the one that was, unless told.
 *
 * @param {{
 *   lines: MapLine[],
 *   selected?: string,
 *   closestZoom?: number,
 *   onSelect: (id: string) => void,
 *   onMenu: (choice: { id: string, x: number, y: number }) => void,
 *   onMiss?: (place: { lat: number, lng: number }) => void,
 * }} options `closestZoom` is how close the map goes to a line that is selected in the list, without
 *   it no closer than it is; `onSelect` hears what the rider selects on the map, '' for nothing any
 *   more, and has to call selectLine; `onMenu` hears a tap on the selected line, and where in the
 *   window it was; `onMiss` hears a tap beside all lines, which else lets go of the selected one
 */
export function showLines({
  lines,
  selected = selectedId,
  closestZoom: closest = 0,
  onSelect,
  onMenu,
  onMiss = () => {
    if (selectedId) letGo();
  },
}) {
  const idsBefore = [...drawn.keys()].join();
  const isNew = !layer;
  if (isNew) {
    clearRouteLayer();
    layer = L.layerGroup().addTo(map);
  }
  listeners = { onSelect, onMenu, onMiss };
  closestZoom = closest;
  updateDrawn(lines);
  placeDiscs();
  // The camera stays where the rider left it.
  liftLine(selected);
  // Offered anew, the chooser closes: it stays while only the roads of its lines arrive.
  if (isNew || [...drawn.keys()].join() !== idsBefore) offerLines(selectableLines);
}

// On the body, so after the menus, which use an Escape first, and before app.js, which closes what
// is behind them.
document.body.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || event.defaultPrevented || !selectedId) return;
  if (currentOpenModal() || openCardId() !== '') return;
  event.preventDefault();
  letGo();
});
