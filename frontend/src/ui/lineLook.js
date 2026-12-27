// What a line on the map looks like: whether it was ridden or is planned, selected or not.
import { PLANNED_TINT } from '../lib/lineColours.js';

const L = window.L;

export const LINE_WEIGHT = 5;
const SELECTED_WEIGHT = 1.5 * LINE_WEIGHT;
export const CASING_PX = 2;
const DIMMED_OPACITY = 0.35;
const DASH = '12 7';
// Not a road yet: from place to place as the crow flies.
const DOTS = '1 11';
// Planned, not ridden; in pairs where the colour comes a second time.
const PLANNED_DOTS = '1 9';
const PLANNED_PAIRS = '1 9 1 19';

/** @typedef {import('./lineSelection.js').MapLine} MapLine */

/** What was planned and what was ridden of it. */
export const allParts = ({ parts, ridden = [] }) => [...parts, ...ridden];

export function strokeOf({ dashed, isPlanned, draft }) {
  if (draft === 'straight') return { dashArray: DOTS, lineCap: 'round' };
  if (isPlanned) return { dashArray: dashed ? PLANNED_PAIRS : PLANNED_DOTS, lineCap: 'round' };
  return dashed ? { dashArray: DASH, lineCap: 'butt' } : {};
}

/** Nothing became of it yet. */
export const isOnlyPlanned = ({ isPlanned = false, ridden }) => isPlanned && !ridden;

const isTinted = ({ isPlanned, draft }) => isPlanned && draft !== 'straight';

/** The white edge sets a line apart from the map, and from a line it crosses. */
export function drawStrokes(line) {
  const { parts, colour, ridden = [] } = line;
  const casing = L.polyline(allParts(line), { color: '#fff', interactive: false });
  const tint = L.polyline(isTinted(line) ? parts : [], { color: colour, interactive: false });
  const stroke = L.polyline(parts, { color: colour, ...strokeOf(line) });
  return { casing, tint, stroke, ride: L.polyline(ridden, { color: colour }) };
}

/**
 * Draws it as it is now, in front of the others if it is selected or pointed at.
 *
 * @param {ReturnType<typeof drawStrokes> & { line: MapLine, discs: any[] }} drawn
 * @param {{ selected: boolean, pointed: boolean, dimmed: boolean }} state
 */
export function styleLine(
  { line, casing, tint, stroke, ride, discs },
  { selected, pointed, dimmed },
) {
  const isLifted = selected || pointed;
  const weight = isLifted ? SELECTED_WEIGHT : LINE_WEIGHT;
  const opacity = dimmed || line.draft === 'old' ? DIMMED_OPACITY : 1;
  // Dots on a white band would look like a road.
  const casingOpacity = line.draft === 'straight' ? 0 : opacity;
  casing.setStyle({ weight: weight + 2 * CASING_PX, opacity: casingOpacity });
  tint.setStyle({ weight, opacity: PLANNED_TINT * opacity });
  stroke.setStyle({ weight, opacity });
  ride.setStyle({ weight, opacity });
  for (const disc of discs) {
    const { classList } = disc.getElement();
    classList.toggle('selected', selected);
    classList.toggle('pointed', pointed);
    classList.toggle('dimmed', dimmed);
    disc.setZIndexOffset(isLifted ? 1000 : 0);
  }
  if (!isLifted) return;
  casing.bringToFront();
  tint.bringToFront();
  stroke.bringToFront();
  ride.bringToFront();
}
