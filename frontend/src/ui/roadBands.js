// A broad band beneath the line of a route where it is a ferry or costs a toll, and the sign on it.
import * as i18n from './i18n.js';
import { createIcon } from './dom.js';
import { map } from './map.js';

const t = i18n.t;
const L = window.L;

/** Above the map itself and below every line. */
const PANE = 'road-bands';
const PANE_Z_INDEX = 390;
const pane = map.createPane(PANE);
Object.assign(pane.style, { zIndex: PANE_Z_INDEX, pointerEvents: 'none' });
const renderer = L.canvas({ pane: PANE });

// Wider than the selected line with its edge.
const WEIGHT = 18;
const OPACITY = 0.9;
const DIMMED_OPACITY = 0.3;
// As the signs in css/tours-and-map.css.
const COLOURS = { ferry: '#0369a1', toll: '#f59e0b' };

const bands = L.layerGroup();

/** @typedef {import('../lib/roadMarks.js').RoadMark & { isDimmed?: boolean }} ShownMark */

/** Draws these in place of those before. @param {ShownMark[]} marks */
export function drawRoadBands(marks) {
  bands.clearLayers();
  // The ferries, which come first, are on top: one can cost a toll too.
  for (const { kind, points, isDimmed = false } of [...marks].reverse()) {
    L.polyline(points, {
      renderer,
      interactive: false,
      color: COLOURS[kind],
      weight: WEIGHT,
      opacity: isDimmed ? DIMMED_OPACITY : OPACITY,
      lineCap: 'butt',
    }).addTo(bands);
  }
  bands.addTo(map);
  // Bands on the canvas leave no element behind, so a test reads them here.
  map.getContainer().dataset.roadBands = marks.map(({ kind }) => kind).join(' ');
}

export function clearRoadBands() {
  bands.clearLayers();
  bands.remove();
  delete map.getContainer().dataset.roadBands;
}

/** @param {'ferry' | 'toll'} kind */
export function createRoadSign(kind) {
  const sign = document.createElement('span');
  sign.className = `road-sign road-sign-${kind}`;
  sign.dataset.testid = 'road-sign';
  sign.append(createIcon(kind));
  return sign;
}

/** @param {'ferry' | 'toll'} kind */
export const roadSignName = (kind) => t(kind === 'ferry' ? 'trip.hasFerry' : 'trip.hasToll');
