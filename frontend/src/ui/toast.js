import * as i18n from './i18n.js';
import { createPausableTimer } from '../lib/pausableTimer.js';
import { createIcon, createTextSpan, toastContainer } from './dom.js';
import { currentOpenModal } from './modal.js';

const t = i18n.t;

// Errors are the only record of a failure, so they stay long enough to be read (#776).
const DURATION_MS = { info: 4000, success: 4000, error: 12_000 };

const clock = {
  setTimer: (callback, delayMs) => setTimeout(callback, delayMs),
  clearTimer: (timer) => clearTimeout(timer),
  now: () => Date.now(),
};

const noop = () => {};

// How to remove each on screen that may give way: an error by its message, any other without an action as NOTICE.
const NOTICE = Symbol('notice');
const replaceable = new Map();

/** Takes away what only says that something is done, where a question follows from it. */
export const dismissNotice = () => replaceable.get(NOTICE)?.();

/** What it takes the place of: a pile covers the page, but an error must be read, and an Undo lasts its time. */
function placeOf({ message, isError, action }) {
  if (isError) return message;
  return action ? Symbol('its own') : NOTICE;
}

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

/** Keeps what had the focus before it came into the toast; answers how to give it back. */
function rememberFocus(toastElement) {
  let before = null;
  toastElement.addEventListener('focusin', ({ relatedTarget }) => {
    if (!toastElement.contains(relatedTarget)) before = relatedTarget;
  });
  return () => {
    before?.focus({ preventScroll: true });
    // What is gone, hidden or behind a dialog takes none.
    if (document.activeElement !== before) currentOpenModal()?.querySelector('button').focus();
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
  const place = placeOf({ message, isError, action });
  replaceable.get(place)?.();
  const toastElement = document.createElement('div');
  toastElement.className = `toast toast-${type}`;
  toastElement.setAttribute('role', isError ? 'alert' : 'status');

  let releaseHolds = noop;
  const timer = createPausableTimer({ callback: () => remove(), delayMs: durationMs, clock });
  function remove() {
    timer.cancel();
    releaseHolds();
    const hadFocus = toastElement.contains(document.activeElement);
    toastElement.remove();
    replaceable.delete(place);
    if (hadFocus) returnFocus();
  }
  const returnFocus = rememberFocus(toastElement);
  replaceable.set(place, remove);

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
      className: 'toast-close',
      icon: 'close',
      label: t('toast.dismissAria'),
      onClick: remove,
    }),
  );

  releaseHolds = holdWhileAttended({ toastElement, timer, onHold, onRelease });
  toastContainer.appendChild(toastElement);
  return remove;
}
