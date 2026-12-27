// The question whether new rides were planned routes: one for a single ride, one list for several.
import * as i18n from './i18n.js';
import { closeModal, openModal, wireModalClose } from './modal.js';
import * as dom from './riddenDom.js';
import { loadStyles } from './styles.js';
import { dismissNotice } from './toast.js';

const t = i18n.t;

/** @typedef {{ planId: string, tourId: string, planName: string, tour: object, collectionNames: string[] }} Question */

const settleNothing = () => {};
let settle = settleNothing;

function finish(answer) {
  closeModal(dom.riddenModal);
  const resolve = settle;
  settle = settleNothing;
  resolve(answer);
}

// Closed without a word it is no answer: neither a yes, nor a no to remember.
const close = () => finish({ ridden: [], refused: [] });

let asked = [];

function answer(isRidden) {
  finish({ ridden: asked.filter(isRidden), refused: asked.filter((one) => !isRidden(one)) });
}

const tickedIds = () =>
  [...dom.riddenList.querySelectorAll('input:checked')].map(({ value }) => value);

function sayYes() {
  const ids = tickedIds();
  answer(({ tourId }) => asked.length === 1 || ids.includes(tourId));
}

function createChoice({ tourId, planName, tour }) {
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.value = tourId;
  checkbox.checked = true;
  const label = document.createElement('label');
  label.className = 'row-btn ridden-choice';
  label.dataset.testid = 'ridden-choice';
  label.append(checkbox, dom.createRowText(tour, planName));
  return label;
}

/** A question about one ride. */
function showOne({ planName, tour, collectionNames }) {
  dom.riddenTitle.textContent = t('ridden.question', { name: planName });
  dom.riddenText.textContent = t('ridden.takesPlace');
  dom.riddenList.after(dom.riddenText);
  dom.fillList(dom.riddenList, [dom.createRowText(tour)]);
  dom.fillList(dom.riddenCollections, collectionNames);
}

function showSeveral(questions) {
  dom.riddenTitle.textContent = t('ridden.severalQuestion');
  dom.riddenText.textContent = t('ridden.severalExplanation');
  dom.riddenList.before(dom.riddenText);
  dom.fillList(dom.riddenList, questions.map(createChoice));
  dom.fillList(dom.riddenCollections, []);
}

/**
 * @param {Question[]} questions at least one
 * @returns {Promise<{ ridden: Question[], refused: Question[] }>} both empty if the rider closed it
 */
export async function askWhichWereRidden(questions) {
  await loadStyles('ridden');
  asked = questions;
  const isOne = questions.length === 1;
  dom.riddenBox.classList.toggle('sheet', isOne);
  if (isOne) showOne(questions[0]);
  else showSeveral(questions);
  dismissNotice();
  return new Promise((resolve) => {
    settle = resolve;
    openModal(dom.riddenModal, close);
  });
}

dom.riddenYesButton.addEventListener('click', sayYes);
dom.riddenNoButton.addEventListener('click', () => answer(() => false));
wireModalClose({ modal: dom.riddenModal, closeButton: dom.closeRiddenButton, onClose: close });
