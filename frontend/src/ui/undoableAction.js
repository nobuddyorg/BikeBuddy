import * as i18n from './i18n.js';
import { toast } from './toast.js';
import { currentOpenModal } from './modal.js';
import { toastContainer } from './dom.js';
import { createPendingActions } from '../lib/pendingActions.js';
import { isUndoShortcut } from '../lib/shortcuts.js';

const t = i18n.t;

export const UNDO_GRACE_MS = 6000;
export const UNDO_KEYS = 'Control+Z Meta+Z';
export const TEXT_FIELD = 'textarea, input:not([type="checkbox"], [type="range"], [type="color"])';

const pendingActions = createPendingActions({
  setTimer: (callback, delayMs) => setTimeout(callback, delayMs),
  clearTimer: (timer) => clearTimeout(timer),
  now: () => Date.now(),
});

// A hidden page may never come back (a closed tab, a phone app switcher): what is still pending
// goes now, with keepalive requests, instead of with the timer that would be lost (#559).
window.addEventListener('pagehide', () => pendingActions.flushAll());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') pendingActions.flushAll();
});

// By Tab, Undo is further away than the grace period lasts.
function pressNewestUndo(event) {
  if (!isUndoShortcut(event) || event.defaultPrevented) return;
  if (event.target.matches(TEXT_FIELD)) return;
  const undoButton = [...toastContainer.querySelectorAll('[aria-keyshortcuts]')].at(-1);
  if (!undoButton) return;
  event.preventDefault();
  const focused = document.activeElement;
  undoButton.click();
  // Undo focuses what it brought back, which lies behind an open dialog.
  if (currentOpenModal()) focused.focus();
}
document.addEventListener('keydown', pressNewestUndo);

/** What the pending actions are about, so a refetch in the Undo window does not bring it back. */
export const pendingKeys = () => pendingActions.pendingKeys();

/** Ends the Undo window of what these keys name; resolves once that is committed. */
export const commitPending = (keys) => pendingActions.flush(keys);

/** Drops every pending action, for a session that ends with nothing left to change. */
export const discardAllPending = () => pendingActions.discardAll();

/** Ends every Undo window; resolves once all of it is committed, or after waitAtMostMs. */
export async function commitAllPending({ waitAtMostMs }) {
  let timeIsUp = false;
  const waitedLongEnough = new Promise((resolve) => setTimeout(resolve, waitAtMostMs)).then(() => {
    timeIsUp = true;
  });
  // The page stays usable meanwhile, so the rider may delete more.
  do await Promise.race([pendingActions.flushAll(), waitedLongEnough]);
  while (pendingActions.hasPending() && !timeIsUp);
}

// The request waits for the Undo window, so Undo needs no server-side restore. Returns how to take
// the notice away early.
export function scheduleUndoable({ message, commit, revert, keys = [] }) {
  const action = pendingActions.schedule({ keys, commit, delayMs: UNDO_GRACE_MS });
  // Hovering or focusing the toast holds the delete with it, so Undo cannot run out mid-reach.
  return toast(message, {
    durationMs: UNDO_GRACE_MS,
    onHold: action.pause,
    onRelease: action.resume,
    action: {
      icon: 'undo',
      label: t('toast.undo'),
      shortcut: { keys: UNDO_KEYS, hint: t('toast.undoHint') },
      onClick: () => {
        if (action.undo()) revert();
        else toast(t('toast.undoTooLate'), { type: 'error' });
      },
    },
  });
}
