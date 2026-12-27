// Undo of an open trip, and the notice with an Undo of its own.
import * as i18n from './i18n.js';
import { TRIP_CHANGED, whenAnnounced } from './events.js';
import { trip, undo, undoLabel } from './tripStore.js';
import { applyChange, say, sayRefusal } from './tripTalk.js';
import { toast } from './toast.js';

const t = i18n.t;

const NOTICE_MS = 6000;

const noNotice = { label: '', remove: () => {} };
// It goes as soon as Undo would take back something else.
let notice = noNotice;

/** Takes the last change back, whatever it was. */
export function takeBack() {
  const { refused, label } = undo();
  if (refused) sayRefusal(refused);
  else say(t('trip.undone', { change: label }));
}

/** Also for the panel that closes: its Undo is about the open trip. */
export function removeNotice() {
  const { remove } = notice;
  notice = noNotice;
  remove();
}

/**
 * A notice with Undo about the last change, also where the head of the trip is out of sight.
 *
 * @param {string} text @param {{ label: string, durationMs?: number, type?: string }} step `label` of that change
 */
export function showUndoNotice(text, { label, durationMs = NOTICE_MS, ...look }) {
  removeNotice();
  const action = { icon: 'undo', label: t('toast.undo'), onClick: takeBack };
  notice = { label, remove: toast(text, { ...look, durationMs, action }) };
}

/**
 * For what takes something away: its notice brings it back.
 *
 * @param {Parameters<typeof applyChange>[0]} operation @param {{ label: string }} step
 */
export function applyWithUndo(operation, { label }) {
  if (!applyChange(operation, { label })) return false;
  showUndoNotice(label, { label });
  return true;
}

whenAnnounced(TRIP_CHANGED, () => {
  if (notice !== noNotice && (!trip() || undoLabel() !== notice.label)) removeNotice();
});
