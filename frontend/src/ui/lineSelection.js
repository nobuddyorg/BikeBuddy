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
import { map, whenCameraFree } from './map.js';
import { currentOpenModal } from './modal.js';
import { clearRouteLayer } from './routes.js';
import { state } from './state.js';

const L = window.L;

const LINE_WEIGHT = 5;
const SELECTED_WEIGHT = 1.5 * LINE_WEIGHT;
const CASING_PX = 2;
const DIMMED_OPACITY = 0.35;
const DASH = '12 7';
const SELECTED_PADDING_PX = 48;
// Between the middles of two numbers, so that neither touches the other.
const DISC_ROOM_PX = 30;

/**
 * @typedef {{
 *   id: string, parts: [number, number][][], colour: string, dashed: boolean, number: number,
 *   label: string,
 * }} MapLine `parts` as routePointSets answers them: between two of them nothing was ridden. A line
 *   without points has none.
 */

/** What is drawn of each line, by its id. */
let drawn = new Map();
let layer = null;
let selectedId = '';
// The rider sees the line where the finger is, so the map stays there.
let tappedId = '';
const NOBODY = { onSelect: () => {}, onMenu: () => {} };
let listeners = NOBODY;

// Lines on the canvas leave no element behind, so a test reads them here.
function recordLines() {
  const { dataset } = map.getContainer();
  dataset.lines = String(drawn.size);
  dataset.selectedLine = selectedId;
}

function pick({ id, x, y }) {
  if (id === selectedId) {
    unlessDoubleTap(() => listeners.onMenu({ id, x, y }));
    return;
  }
  tappedId = id;
  listeners.onSelect(id);
}

const letGo = () => listeners.onSelect('');

const selectableLines = {
  lines: () => [...drawn].map(([id, { line }]) => ({ id, parts: line.parts })),
  weight: () => LINE_WEIGHT,
  entry: (id) => {
    const { colour, number, label } = drawn.get(id).line;
    return { ...tourEntry(id), name: label, colour, number };
  },
  onPick: pick,
  onMiss: () => {
    if (selectedId) letGo();
  },
};

/** The white edge sets a line apart from the map, and from a line it crosses. */
function drawStrokes({ parts, colour, dashed }) {
  const casing = L.polyline(parts, { color: '#fff', interactive: false });
  const stroke = L.polyline(parts, {
    color: colour,
    ...(dashed && { dashArray: DASH, lineCap: 'butt' }),
  });
  return { casing, stroke };
}

function drawDisc({ line, spots }) {
  const { id, number, colour, label } = line;
  const disc = L.marker(map.unproject(spots[0], 0), {
    icon: L.divIcon({
      className: 'line-disc-marker',
      html: createLineDisc({ number, colour }),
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
    discs: spots.length > 0 ? [drawDisc({ line, spots })] : [],
  };
}

// Where a number has room depends on the zoom.
function placeDiscs() {
  const numbered = [...drawn.values()].filter(({ discs }) => discs.length > 0);
  const places = spreadDiscs({
    spots: numbered.map(({ spots }) => spots),
    room: DISC_ROOM_PX / pxPerWorldUnit(),
  });
  numbered.forEach(({ discs: [disc] }, index) => {
    const { place, isCrowded } = places[index];
    disc.setLatLng(map.unproject(place, 0));
    disc.getElement().classList.toggle('crowded', isCrowded);
  });
}
map.on('zoomend', placeDiscs);

function styleLine({ casing, stroke, discs }, { selected, dimmed }) {
  const weight = selected ? SELECTED_WEIGHT : LINE_WEIGHT;
  const opacity = dimmed ? DIMMED_OPACITY : 1;
  casing.setStyle({ weight: weight + 2 * CASING_PX, opacity });
  stroke.setStyle({ weight, opacity });
  for (const disc of discs) {
    const { classList } = disc.getElement();
    classList.toggle('selected', selected);
    classList.toggle('dimmed', dimmed);
    disc.setZIndexOffset(selected ? 1000 : 0);
  }
  if (!selected) return;
  casing.bringToFront();
  stroke.bringToFront();
}

/** No closer than the map is already: from row to row it would jump in and out. */
function bringIntoView(points) {
  const bounds = L.latLngBounds(points);
  if (map.getBounds().contains(bounds)) return;
  whenCameraFree((moveOptions) => {
    map.invalidateSize();
    map.fitBounds(bounds, {
      padding: [SELECTED_PADDING_PX, SELECTED_PADDING_PX],
      maxZoom: map.getZoom(),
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
  // A tap may still wait for a second one, or the chooser for an answer.
  listeners = NOBODY;
  recordLines();
}

/**
 * Selects as the list does: lifts this line, dims the others, and moves the map only if the line is
 * not fully in view, and not at all after a tap on it. '' lets go. Calls neither `onSelect` nor
 * `onMenu`.
 *
 * @param {string} id
 */
export function selectLine(id) {
  selectedId = drawn.has(id) ? id : '';
  for (const [lineId, line] of drawn) {
    const selected = lineId === selectedId;
    styleLine(line, { selected, dimmed: selectedId !== '' && !selected });
  }
  recordLines();
  if (selectedId && selectedId !== tappedId) bringIntoView(drawn.get(id).line.parts.flat());
  tappedId = '';
}

/**
 * Draws these lines in place of all others, one of them selected: the one that was, unless told.
 *
 * @param {{
 *   lines: MapLine[],
 *   selected?: string,
 *   onSelect: (id: string) => void,
 *   onMenu: (choice: { id: string, x: number, y: number }) => void,
 * }} options `onSelect` hears what the rider selects on the map, '' for nothing any more, and has to
 *   call selectLine; `onMenu` hears a tap on the selected line, and where in the window it was
 */
export function showLines({ lines, selected = selectedId, onSelect, onMenu }) {
  clearRouteLayer();
  hideLines();
  listeners = { onSelect, onMenu };
  drawn = new Map(
    lines.filter(({ parts }) => parts.length > 0).map((line) => [line.id, drawLine(line)]),
  );
  layer = L.layerGroup(
    [...drawn.values()].flatMap(({ casing, stroke, discs }) => [casing, stroke, ...discs]),
  ).addTo(map);
  placeDiscs();
  // The camera stays where the rider left it.
  tappedId = selected;
  selectLine(selected);
  offerLines(selectableLines);
}

// On the body, so after the menus, which use an Escape first, and before app.js, which closes what
// is behind them.
document.body.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || event.defaultPrevented || !selectedId) return;
  if (currentOpenModal() || state.selectedTourId !== null) return;
  event.preventDefault();
  letGo();
});
