// @ts-check

import { hideHome, homesOf } from './hideHome.js';

/** @typedef {import('./hideHome.js').Line} Line */

const hasPoints = (/** @type {Line} */ { parts }) => parts.some((part) => part.length > 0);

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
  const ownLines = start ? [{ id: '', parts: [[start]] }] : lines;
  const homes = homesOf([...allLines, ...ownLines]);
  const { lines: shown, mostlyHiddenIds } = hideHome({ lines, homes, ...circle });
  const problem = shown.some(hasPoints) ? '' : 'share.nothingLeft';
  return { lines: shown, mostlyHiddenIds, problem };
}
