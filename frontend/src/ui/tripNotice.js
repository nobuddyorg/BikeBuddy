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
 * The same for what takes something away: its notice brings it back, also where the head of the trip is
 * out of sight.
 *
 * @param {Parameters<typeof applyChange>[0]} operation @param {{ label: string }} step
 */
export function applyWithUndo(operation, { label }) {
  if (!applyChange(operation, { label })) return false;
  removeNotice();
  const remove = toast(label, {
    durationMs: NOTICE_MS,
    action: { label: t('toast.undo'), onClick: takeBack },
  });
  notice = { label, remove };
  return true;
}

whenAnnounced(TRIP_CHANGED, () => {
  if (notice !== noNotice && (!trip() || undoLabel() !== notice.label)) removeNotice();
});
