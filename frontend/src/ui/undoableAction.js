import * as i18n from './i18n.js';
import { toast } from './toast.js';
import { createPendingActions } from '../lib/pendingActions.js';

const t = i18n.t;

const UNDO_GRACE_MS = 6000;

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

// The request waits for the Undo window, so Undo needs no server-side restore.
export function scheduleUndoable({ message, commit, revert, keys = [] }) {
  const action = pendingActions.schedule({ keys, commit, delayMs: UNDO_GRACE_MS });
  // Hovering or focusing the toast holds the delete with it, so Undo cannot run out mid-reach.
  toast(message, {
    type: 'success',
    durationMs: UNDO_GRACE_MS,
    onHold: action.pause,
    onRelease: action.resume,
    action: {
      label: t('toast.undo'),
      onClick: () => {
        if (action.undo()) revert();
        else toast(t('toast.undoTooLate'), { type: 'error' });
      },
    },
  });
}
