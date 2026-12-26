// One question with a few answers, each a button: which day, which trip, which nights.
import * as dom from './tripDom.js';
import { closeModal, openModal, wireModalClose } from './modal.js';
import { createTextSpan } from './dom.js';

/** @type {(value: string) => void} */
let answer = () => {};

function settle(value) {
  const answered = answer;
  answer = () => {};
  closeModal(dom.tripChoiceModal);
  answered(value);
}

function createChoice({ value, label, meta = '', isCurrent = false }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-secondary trip-choice';
  button.dataset.testid = 'trip-choice';
  if (isCurrent) button.setAttribute('aria-current', 'true');
  button.append(createTextSpan('trip-choice-label', label));
  if (meta) button.append(' ', createTextSpan('trip-choice-meta', meta));
  button.addEventListener('click', () => settle(value));
  const item = document.createElement('li');
  item.append(button);
  return item;
}

/**
 * Asks, and answers the value that was chosen; '' if the dialog was closed without one.
 *
 * @param {{
 *   title: string, message?: string,
 *   choices: { value: string, label: string, meta?: string, isCurrent?: boolean }[],
 * }} question `isCurrent` for how it is now
 * @returns {Promise<string>}
 */
export function askChoice({ title, message = '', choices }) {
  dom.tripChoiceTitle.textContent = title;
  dom.tripChoiceMessage.textContent = message;
  dom.tripChoiceList.replaceChildren(...choices.map(createChoice));
  openModal(dom.tripChoiceModal, () => settle(''));
  return new Promise((resolve) => {
    answer = resolve;
  });
}

wireModalClose({
  modal: dom.tripChoiceModal,
  closeButton: dom.closeTripChoiceButton,
  onClose: () => settle(''),
});
