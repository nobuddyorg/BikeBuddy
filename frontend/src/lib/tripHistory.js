// @ts-check

import { tripBody } from './tripOperations.js';

/** @typedef {import('./tripDays.js').Trip & { revision: number }} StoredTrip */
/**
 * @typedef {{ before: StoredTrip, label: string, group: string, atMs: number }} Step the trip before a
 *   change; `label` names the change, `group` the control it was made with, '' for none
 */

const MOST_STEPS = 30;
const ONE_STEP_MS = 1500;

/**
 * Taps on one stepper or slider in quick succession are taken back together.
 *
 * @param {Step[]} history @param {Step} step @returns {Step[]}
 */
export function remember(history, step) {
  const last = history[history.length - 1];
  const continues =
    step.group !== '' && last?.group === step.group && step.atMs - last.atMs <= ONE_STEP_MS;
  return continues
    ? [...history.slice(0, -1), { ...step, before: last.before }]
    : [...history, step].slice(-MOST_STEPS);
}

/**
 * The last change taken back, as a change of its own. Refused once another device's version was
 * taken in, which the older trip would undo with it.
 *
 * @param {Step[]} history @param {{ document: StoredTrip }} current
 */
export function undoStep(history, { document }) {
  const last = history[history.length - 1];
  if (!last) return { refused: 'nothingToDo' };
  const { before, label } = last;
  if (before.revision !== document.revision) return { refused: 'changedElsewhere' };
  return {
    operation: { kind: 'restore', trip: tripBody(before), loadedRevision: before.revision },
    label,
    history: history.slice(0, -1),
  };
}
