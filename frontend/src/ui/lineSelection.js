// Several lines on the map, each in its own colour, of which one can be selected.
import { map } from './map.js';
import { clearRouteLayer } from './routes.js';

const L = window.L;

const LINE_WEIGHT = 5;
const SELECTED_WEIGHT = 1.5 * LINE_WEIGHT;
const DIMMED_OPACITY = 0.35;
const DASH = '10 8';

/**
 * @typedef {{
 *   id: string, parts: [number, number][][], colour: string, dashed: boolean, number: number,
 *   label: string,
 * }} MapLine `parts` as routePointSets answers them: between two of them nothing was ridden. A line
 *   without points has none.
 */

let polylines = new Map();
let layer = null;
let selectedId = '';

// Lines on the canvas leave no element behind, so a test reads them here.
function recordLines() {
  const { dataset } = map.getContainer();
  dataset.lines = String(polylines.size);
  dataset.selectedLine = selectedId;
}

/** Takes the lines off the map; whoever had the map before draws again. */
export function hideLines() {
  if (layer) map.removeLayer(layer);
  layer = null;
  polylines = new Map();
  selectedId = '';
  recordLines();
}

/**
 * Selects as the list does: lifts this line, dims the others, and moves the map only if the line is
 * not fully in view. '' lets go. Calls neither `onSelect` nor `onMenu`.
 *
 * @param {string} id
 */
export function selectLine(id) {
  selectedId = polylines.has(id) ? id : '';
  for (const [lineId, polyline] of polylines) {
    const isSelected = lineId === selectedId;
    polyline.setStyle({
      weight: isSelected ? SELECTED_WEIGHT : LINE_WEIGHT,
      opacity: isSelected || !selectedId ? 1 : DIMMED_OPACITY,
    });
    if (isSelected) polyline.bringToFront();
  }
  recordLines();
}

/**
 * Draws these lines in place of all others; the selected one stays selected if it is among them.
 *
 * @param {{
 *   lines: MapLine[],
 *   onSelect: (id: string) => void,
 *   onMenu: (choice: { id: string, x: number, y: number }) => void,
 * }} options `onSelect` hears what the rider selects on the map, '' for nothing any more, and has to
 *   call selectLine; `onMenu` hears a tap on the selected line, and where in the window it was
 */
export function showLines({ lines, onSelect, onMenu }) {
  const selectedBefore = selectedId;
  clearRouteLayer();
  hideLines();
  polylines = new Map(
    lines.map(({ id, parts, colour, dashed }) => {
      const polyline = L.polyline(parts, { color: colour, dashArray: dashed ? DASH : undefined });
      polyline.on('click', ({ originalEvent: { clientX: x, clientY: y } }) =>
        id === selectedId ? onMenu({ id, x, y }) : onSelect(id),
      );
      return [id, polyline];
    }),
  );
  layer = L.layerGroup([...polylines.values()]).addTo(map);
  selectLine(selectedBefore);
}
