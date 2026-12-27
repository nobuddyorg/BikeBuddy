// Takes back the changes of the stops, the newest first. Nothing waits for the end of a notice: the
// plan is changed at once, and Undo changes it again.
import { isUndoShortcut } from '../lib/shortcuts.js';
import * as i18n from './i18n.js';
import { currentOpenModal } from './modal.js';
import { state } from './state.js';
import { toast } from './toast.js';
import { TEXT_FIELD, UNDO_GRACE_MS, UNDO_KEYS } from './undoableAction.js';

const t = i18n.t;

// The line, a pin or a row on its way: the stops must not change under it.
const HELD = '.dragging-planned-line, .leaflet-dragging, .planner-stops.reordering';

const noop = () => {};

// What the stops were before each change since the plan came on screen; the lists never change.
let earlier = [];
// It goes as soon as Undo would take back something else.
let removeNotice = noop;
let restore;

export function rememberStops(stops) {
  removeNotice();
  earlier.push(stops);
}

export const changeCount = () => earlier.length;

/** Those after the first `count` never were; without one, another plan or none is on screen. */
export function forgetChanges(count = 0) {
  removeNotice();
  earlier.length = count;
}

function takeBack() {
  removeNotice();
  restore(earlier.pop());
}

/** For a change that is easily made by mistake: the newest. @param {string} message */
export function offerUndo(message) {
  const shortcut = { keys: UNDO_KEYS, hint: t('toast.undoHint') };
  const remove = toast(message, {
    durationMs: UNDO_GRACE_MS,
    action: { icon: 'undo', label: t('toast.undo'), shortcut, onClick: takeBack },
  });
  removeNotice = () => {
    removeNotice = noop;
    remove();
  };
}

function takeBackByKey(event) {
  if (!isUndoShortcut(event) || !state.planning || currentOpenModal()) return;
  if (earlier.length === 0 || event.target.matches(TEXT_FIELD)) return;
  event.preventDefault();
  if (!document.querySelector(HELD)) takeBack();
}

/** @param {{ onUndo: (stops: object[]) => void }} planner */
export function setupPlannerUndo({ onUndo }) {
  restore = onUndo;
  // Before the listener that presses the newest notice, which would take back a second change.
  document.addEventListener('keydown', takeBackByKey, { capture: true });
}
