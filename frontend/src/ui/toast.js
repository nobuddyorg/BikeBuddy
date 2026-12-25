import * as i18n from './i18n.js';
import { createPausableTimer } from '../lib/pausableTimer.js';
import { createTextSpan, toastContainer } from './dom.js';

const t = i18n.t;

// Errors are the only record of a failure, so they stay long enough to be read (#776).
const DURATION_MS = { info: 4000, success: 4000, error: 12_000 };

const clock = {
  setTimer: (callback, delayMs) => setTimeout(callback, delayMs),
  clearTimer: (timer) => clearTimeout(timer),
  now: () => Date.now(),
};

const noop = () => {};

// How to remove each error that is on screen, by its message.
const shownErrors = new Map();

function createButton({ className, testId, label, onClick }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.dataset.testid = testId;
  button.textContent = label;
  button.addEventListener('click', onClick);
  return button;
}

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

// An icon, not a ✕ glyph, so the toast's text stays its message alone.
function createCloseButton(onClick) {
  const button = createButton({
    className: 'toast-close',
    testId: 'toast-close',
    label: '',
    onClick,
  });
  button.setAttribute('aria-label', t('toast.dismissAria'));
  const icon = document.createElementNS(SVG_NAMESPACE, 'svg');
  icon.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NAMESPACE, 'use');
  use.setAttribute('href', 'icons.svg#close');
  icon.appendChild(use);
  button.appendChild(icon);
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
 * An action's shortcut ({ keys, hint }) is only announced here; the caller listens for the keys.
 * Returns how to take it away early.
 * onHold/onRelease run as attention to the toast starts and ends, e.g. to hold a pending delete.
 */
export function toast(
  message,
  { type = 'info', durationMs = DURATION_MS[type], action, onHold = noop, onRelease = noop } = {},
) {
  // A repeated failure replaces its message: a pile of them covers the button to try again.
  if (type === 'error') shownErrors.get(message)?.();
  const toastElement = document.createElement('div');
  toastElement.className = `toast toast-${type}`;
  toastElement.setAttribute('role', type === 'error' ? 'alert' : 'status');

  let releaseHolds = noop;
  const timer = createPausableTimer({ callback: () => remove(), delayMs: durationMs, clock });
  function remove() {
    timer.cancel();
    releaseHolds();
    toastElement.remove();
    if (shownErrors.get(message) === remove) shownErrors.delete(message);
  }
  if (type === 'error') shownErrors.set(message, remove);

  const text = document.createElement('span');
  text.className = 'toast-message';
  text.textContent = message;
  toastElement.appendChild(text);
  if (action) {
    const actionButton = createButton({
      className: 'toast-action',
      testId: 'toast-action',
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
  toastElement.appendChild(createCloseButton(remove));

  releaseHolds = holdWhileAttended({ toastElement, timer, onHold, onRelease });
  toastContainer.appendChild(toastElement);
  return remove;
}
