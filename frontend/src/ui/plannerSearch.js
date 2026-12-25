import * as i18n from './i18n.js';
import * as dom from './dom.js';
import { map, isMobileLayout } from './map.js';
import { toStop } from './plannerMap.js';
import { lookUpPlaces } from './plannerRequests.js';
import { scrollArea } from './plannerScroll.js';

const t = i18n.t;

// The API refuses a shorter text; the input's maxlength holds the upper limit.
const MIN_TEXT_LENGTH = 2;

// The text being looked up; an answer to any other one is dropped.
let pendingText = '';

// Found places are listed below, so their count is only for a screen reader.
function showStatus(message, { listed = false } = {}) {
  dom.plannerSearchStatus.textContent = message;
  dom.plannerSearchStatus.classList.toggle('visually-hidden', listed);
}

/** What tells the place from others of its name, such as "Castle · Château de …, Alsace". */
function detailText({ kind, detail }) {
  const kindName = kind ? t(`planner.placeKind.${kind}`) : '';
  return [kindName, detail].filter(Boolean).join(' · ');
}

function placeRow(place, onPick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'planner-place';
  button.dataset.testid = 'planner-place';
  button.append(
    dom.createTextSpan('planner-place-name', place.name),
    dom.createTextSpan('planner-place-detail', detailText(place)),
  );
  button.addEventListener('click', () => onPick(place));
  const row = document.createElement('li');
  row.append(button);
  return row;
}

function clearAnswer() {
  pendingText = '';
  dom.plannerSearchForm.classList.remove('searching');
  dom.plannerPlaces.replaceChildren();
  showStatus('');
}

/** @returns {boolean} whether there was anything to clear */
export function clearSearch() {
  const wasInUse =
    dom.plannerSearchInput.value !== '' || dom.plannerSearchStatus.textContent !== '';
  if (dom.plannerPlaces.contains(document.activeElement)) dom.plannerSearchInput.focus();
  dom.plannerSearchInput.value = '';
  clearAnswer();
  return wasInUse;
}

// Whoever has gone on to the stops meanwhile stays there.
function isWaitingAtSearch() {
  const area = scrollArea();
  const form = dom.plannerSearchForm.getBoundingClientRect();
  return (
    dom.plannerSearchForm.contains(document.activeElement) &&
    form.bottom > area.top &&
    form.top < area.bottom
  );
}

function showPlaces(places, onPick) {
  if (places.length === 0) {
    showStatus(t('planner.searchNone'));
    return;
  }
  const goesToPlaces = isMobileLayout() && isWaitingAtSearch();
  showStatus(t('planner.searchFound', { count: places.length }), { listed: true });
  dom.plannerPlaces.replaceChildren(...places.map((place) => placeRow(place, onPick)));
  if (!goesToPlaces) return;
  if (document.activeElement === dom.plannerSearchButton) {
    dom.plannerPlaces.querySelector('button').focus();
  }
  // The keyboard and the sticky map leave a phone little room for the list.
  dom.plannerSearchForm.scrollIntoView();
}

async function search(onPick) {
  const text = dom.plannerSearchInput.value.trim();
  if (text === pendingText && text !== '') return;
  clearAnswer();
  if (text.length < MIN_TEXT_LENGTH) {
    showStatus(t('errors.placeInvalid'));
    return;
  }
  // Off the field, which closes the phone's keyboard; showPlaces takes the focus on from here.
  if (isMobileLayout()) dom.plannerSearchButton.focus();
  pendingText = text;
  showStatus(t('planner.searching'));
  dom.plannerSearchForm.classList.add('searching');
  const { answer, problem } = await lookUpPlaces({ text, near: toStop(map.getCenter()) });
  if (pendingText !== text) return;
  clearAnswer();
  if (problem) showStatus(problem);
  else showPlaces(answer.places, onPick);
}

/** A full route takes no further place. */
export function setSearchEnabled(enabled) {
  dom.plannerSearchInput.disabled = !enabled;
  dom.plannerSearchButton.disabled = !enabled;
  if (!enabled) clearSearch();
}

// On a phone the search field would bring the keyboard up over the map.
export function focusAfterPick() {
  const target =
    isMobileLayout() || dom.plannerSearchInput.disabled ? dom.plannerTitle : dom.plannerSearchInput;
  target.focus();
}

export function setupPlannerSearch({ onPick }) {
  // Only submitting asks: the place service forbids search as you type.
  dom.plannerSearchForm.addEventListener('submit', (event) => {
    event.preventDefault();
    search(onPick);
  });
  dom.plannerSearchInput.addEventListener('input', () => {
    if (dom.plannerSearchInput.value === '') clearAnswer();
  });
}
