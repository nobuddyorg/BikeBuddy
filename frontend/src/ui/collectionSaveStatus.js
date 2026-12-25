import * as i18n from './i18n.js';
import { collectionSaveStatus } from './collectionDom.js';

const t = i18n.t;

const SLOW_MS = 1000;
const SAVED_SHOWN_MS = 4000;

const PROBLEMS = {
  retrying: () => t('collection.notSaved'),
  signedOut: () => t('collection.signInToSave'),
  refused: (problem) => problem,
};

let timer;
let shownState = 'saved';
// A quick save is not worth a word, but the end of what was said before is.
let owesAnswer = false;

function show(text) {
  clearTimeout(timer);
  collectionSaveStatus.textContent = text;
}

function showSaved(mergeKey) {
  const text = owesAnswer ? t('collection.saved') : '';
  owesAnswer = false;
  show(mergeKey ? t(mergeKey) : text);
  if (!mergeKey && text) timer = setTimeout(() => show(''), SAVED_SHOWN_MS);
}

function showSlowSave() {
  owesAnswer = true;
  show(t('collection.saving'));
}

/**
 * What saving has to say of the open collection, on every change of it.
 *
 * @param {{ state: import('../lib/saveQueue.js').State, problem: string, mergeKey: string }} saving
 */
export function renderSaveStatus({ state, problem, mergeKey }) {
  const isSame = state === shownState;
  shownState = state;
  if (PROBLEMS[state]) {
    owesAnswer = true;
    show(PROBLEMS[state](problem));
  } else if (state === 'saved') {
    if (!isSame || mergeKey) showSaved(mergeKey);
  } else if (!isSame && !owesAnswer) {
    show('');
    if (state === 'saving') timer = setTimeout(showSlowSave, SLOW_MS);
  }
}

export function clearSaveStatus() {
  shownState = 'saved';
  owesAnswer = false;
  show('');
}
