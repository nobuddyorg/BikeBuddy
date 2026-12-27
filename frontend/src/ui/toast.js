import * as i18n from './i18n.js';
import { createPausableTimer } from '../lib/pausableTimer.js';
import { createIcon, createTextSpan, toastContainer } from './dom.js';

const t = i18n.t;

// Errors are the only record of a failure, so they stay long enough to be read (#776).
const DURATION_MS = { info: 4000, success: 4000, error: 12_000 };

const clock = {
  setTimer: (callback, delayMs) => setTimeout(callback, delayMs),
  clearTimer: (timer) => clearTimeout(timer),
  now: () => Date.now(),
};

const noop = () => {};

/**
 * How to take away the one on screen that has no action, and whether it is an error.
 * @type {{ remove: () => void, isError: boolean } | undefined}
 */
let shownNotice;

// With an icon, its label is the name alone, so the toast's text stays its message.
function createButton({ className, icon, label, onClick }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.dataset.testid = className;
  if (icon) {
    button.title = label;
    button.setAttribute('aria-label', label);
    button.append(createIcon(icon));
  } else button.textContent = label;
  button.addEventListener('click', onClick);
  return button;
}

// Read out with the message: the button is out of the keyboard's reach while the toast lasts.
function createShortcutHint(text) {
  const hint = createTextSpan('visually-hidden pointer-fine-only', text);
  hint.dataset.testid = 'toast-hint';
  return hint;
}

// While the pointer is over it or focus is inside, the toast (and onHold's caller) waits.
function holdWhileAttended({ toastElement, timer, onHold, onRelease }) {
  const reasons = new Set();
  const hold = (reason) => {
    if (reasons.size === 0) {
      timer.pause();
      onHold();
    }
    reasons.add(reason);
  };
  const release = (reason) => {
    if (!reasons.delete(reason) || reasons.size > 0) return;
    timer.resume();
    onRelease();
  };
  toastElement.addEventListener('pointerenter', () => hold('pointer'));
  toastElement.addEventListener('pointerleave', () => release('pointer'));
  toastElement.addEventListener('focusin', () => hold('focus'));
  toastElement.addEventListener('focusout', (event) => {
    if (!toastElement.contains(event.relatedTarget)) release('focus');
  });
  // Removed while held: whatever it held carries on.
  return () => {
    if (reasons.size > 0) onRelease();
    reasons.clear();
  };
}

/**
 * Only its own buttons dismiss a toast: a near miss on Undo must not take Undo away with it.
 * An action has a label, and may have an icon that is shown in its place. Its shortcut ({ keys, hint }) is only announced here; the caller listens for the keys.
 * Returns how to take it away early.
 * onHold/onRelease run as attention to the toast starts and ends, e.g. to hold a pending delete.
 */
export function toast(
  message,
  { type = 'info', durationMs = DURATION_MS[type], action, onHold = noop, onRelease = noop } = {},
) {
  const isError = type === 'error';
  // A pile of them covers the page; but only another error takes the place of an error, or it is never read.
  if (!action && (isError || !shownNotice?.isError)) shownNotice?.remove();
  const toastElement = document.createElement('div');
  toastElement.className = `toast toast-${type}`;
  toastElement.setAttribute('role', isError ? 'alert' : 'status');

  let releaseHolds = noop;
  const timer = createPausableTimer({ callback: () => remove(), delayMs: durationMs, clock });
  function remove() {
    timer.cancel();
    releaseHolds();
    toastElement.remove();
    if (shownNotice?.remove === remove) shownNotice = undefined;
  }
  if (!action) shownNotice = { remove, isError };

  const text = document.createElement('span');
  text.className = 'toast-message';
  text.textContent = message;
  toastElement.appendChild(text);
  if (action) {
    const actionButton = createButton({
      className: 'toast-action',
      icon: action.icon,
      label: action.label,
      onClick: () => {
        action.onClick();
        remove();
      },
    });
    if (action.shortcut) {
      actionButton.setAttribute('aria-keyshortcuts', action.shortcut.keys);
      toastElement.appendChild(createShortcutHint(action.shortcut.hint));
    }
    toastElement.appendChild(actionButton);
  }
  toastElement.appendChild(
    createButton({
      ...{ className: 'toast-close', icon: 'close', label: t('toast.dismissAria') },
      onClick: remove,
    }),
  );

  releaseHolds = holdWhileAttended({ toastElement, timer, onHold, onRelease });
  toastContainer.appendChild(toastElement);
  return remove;
}
