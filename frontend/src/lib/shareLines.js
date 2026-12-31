// @ts-check

import { hideHome, homesOf } from './hideHome.js';
import { riddenLines } from './riddenRoads.js';

/** @typedef {import('./hideHome.js').Line} Line */

const hasPoints = (/** @type {Line} */ { parts }) => parts.some((part) => part.length > 0);

// What the ground of a picture may carry of the rider's other rides: as much as the pale layer of
// the map itself takes.
const MOST_BEHIND_POINTS = 20_000;

/**
 * Where the homes of the picture's lines and of all the rider's tours are.
 *
 * @param {{ lines: Line[], allLines: Line[], start?: import('./hideHome.js').LatLon }} rides `start`
 *   of a trip that is planned: the home its days lead from, while their own ends are hotels
 * @returns {import('./hideHome.js').Place[]}
 */
export const homesFor = ({ lines, allLines, start }) =>
  homesOf([...allLines, ...(start ? [{ parts: [[start]] }] : lines)]);

/**
 * The rider's other roads, thinned out together as the map's pale layer is, and without a road the
 * picture already shows. Where the homes are hidden, shareLayout cuts them out of these as well.
 *
 * @param {{ lines: Line[], allLines: Line[] }} rides `allLines` of all the rider's tours
 * @returns {Line[]}
 */
export function linesBehind({ lines, allLines }) {
  const shown = new Set(lines.map(({ id }) => id));
  const parts = allLines
    .filter((line) => !shown.has(line.id) && hasPoints(line))
    .flatMap(({ parts }) => parts)
    .filter((part) => part.length > 1);
  return riddenLines(parts, { mostPoints: MOST_BEHIND_POINTS }).map((part) => ({
    id: 'behind',
    parts: [part],
  }));
}

/**
 * The lines of a picture with everything on them.
 *
 * @template {Line} L
 * @param {L[]} lines
 */
export const wholeLines = (lines) => ({
  lines,
  /** @type {string[]} */
  mostlyHiddenIds: [],
  problem: lines.some(hasPoints) ? '' : 'share.failed',
});

/**
 * The lines without the home, or none at all while one of the homes may be unknown.
 *
 * @template {Line} L
 * @param {{ lines: L[], allLines: Line[], start?: import('./hideHome.js').LatLon }} rides `allLines` of
 *   all the rider's tours: the homes are theirs. `start` of a trip that is planned: the home its days
 *   lead from, while their own ends are hotels
 * @param {{ radiusKm: number, shift: number }} circle as hideHome takes it
 */
export function linesWithoutHome({ lines, allLines, start }, circle) {
  if (![...allLines, ...lines].every(hasPoints)) {
    return { lines: [], mostlyHiddenIds: [], problem: 'share.homeUnknown' };
  }
  const ownLines = start ? [{ parts: [[start]] }] : lines;
  const homes = homesOf([...allLines, ...ownLines]);
  const { lines: shown, mostlyHiddenIds } = hideHome({ lines, homes, ...circle });
  const problem = shown.some(hasPoints) ? '' : 'share.nothingLeft';
  return { lines: shown, mostlyHiddenIds, problem };
}
