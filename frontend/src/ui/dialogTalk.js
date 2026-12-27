// What a dialog says while it works, and the button that waits meanwhile.
import { setVisible } from './dom.js';
import { COLLECTIONS_CHANGED, whenAnnounced } from './events.js';
import { state } from './state.js';

/** Takes the place of the problem before; '' for none. @param {HTMLElement} element @param {string} problem */
export function showProblem(element, problem) {
  element.textContent = problem;
  setVisible(element, problem !== '');
  // The button that asked for it may stand below what scrolls.
  if (problem) element.scrollIntoView({ block: 'nearest' });
}

/**
 * Answers the action, but ignored while it is at work: `disabled` would take the focus off the button.
 *
 * @template Subject
 * @param {HTMLElement} button @param {(subject: Subject) => Promise<unknown>} action
 */
export function onceAtATime(button, action) {
  let isBusy = false;
  return async (subject) => {
    if (isBusy) return;
    isBusy = true;
    button.setAttribute('aria-disabled', 'true');
    try {
      await action(subject);
    } finally {
      isBusy = false;
      button.removeAttribute('aria-disabled');
    }
  };
}

export const pause = (delayMs) => new Promise((resolve) => setTimeout(resolve, delayMs));

const MS_PER_SECOND = 1000;

/** For askInTurn: tells how long it waits. @param {(seconds: number) => void} say */
export const pauseSaying = (say) => async (delayMs) => {
  say(Math.ceil(delayMs / MS_PER_SECOND));
  await pause(delayMs);
};

/** For what the next person at this browser must not see. @param {() => void} forget */
export const whenSessionEnds = (forget) =>
  whenAnnounced(COLLECTIONS_CHANGED, () => {
    if (!state.user) forget();
  });
