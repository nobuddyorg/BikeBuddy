// A place of a text in the list to check: what was found for it, and what else it can be.
import { LEFT_OUT } from '../lib/itineraryCheck.js';
import * as i18n from './i18n.js';
import { createIcon, createTextSpan, setVisible } from './dom.js';
import { createPlaceField } from './placeField.js';
import { createPlaceRow, placeDetail } from './placeSearch.js';

const t = i18n.t;

/** What stands below the name, instead of a place. */
const STATE_KEYS = { missing: 'trip.checkNotFound', leftOut: 'trip.skipped' };
const TO_LOOK_AT = ['missing', 'several'];

let count = 0;

function createButton({ className, label, testId }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.dataset.testid = testId;
  button.textContent = label;
  return button;
}

const placeText = (place) => [place.name, placeDetail(place)].filter(Boolean).join(', ');

function answerText({ state, place }) {
  if (place) return placeText(place);
  return STATE_KEYS[state] ? t(STATE_KEYS[state]) : '…';
}

/** The search can answer a place twice, as a town and as its centre. */
const eachOnce = (places) => [
  ...new Map(places.map((place) => [placeText(place), place])).values(),
];

const isSamePlace = (one, other) => one.lat === other?.lat && one.lon === other?.lon;

/**
 * @param {{ name: string, onChoose: (choice?: object | typeof LEFT_OUT) => void }} place `name` as the
 *   text has it; `onChoose` without a choice takes the last one back
 */
export function createPlaceCheck({ name, onChoose }) {
  count += 1;
  const answer = createTextSpan('trip-check-answer', '');
  const text = document.createElement('span');
  text.className = 'trip-check-text';
  text.append(createTextSpan('trip-check-name', name), ' ', answer);
  const head = createButton({
    className: 'trip-check-place',
    label: '',
    testId: 'trip-check-place',
  });
  head.append(text, createIcon('chevron-right'));

  const hint = document.createElement('p');
  hint.className = 'planner-hint';
  const list = document.createElement('ul');
  list.className = 'planner-places';
  list.setAttribute('aria-label', t('planner.resultsAria'));
  const searchBox = document.createElement('div');
  searchBox.className = 'trip-search';
  const leaveOut = createButton({
    className: 'btn btn-secondary',
    label: t('trip.checkLeaveOut'),
    testId: 'trip-check-leave-out',
  });
  const box = document.createElement('div');
  box.id = `trip-check-place-${count}`;
  box.className = 'trip-check-choices hidden';
  box.append(hint, list, searchBox, leaveOut);
  head.setAttribute('aria-controls', box.id);

  const element = document.createElement('li');
  element.append(head, box);

  let field;
  /** @type {import('../lib/itineraryCheck.js').Check & { others?: object[] }} */
  let shown = { name, state: 'waiting' };

  function createSearch() {
    field = createPlaceField({
      container: searchBox,
      label: t('trip.checkSearch'),
      onPick: take,
    });
    // A landmark for each place would be too many.
    searchBox.querySelector('form').removeAttribute('role');
  }

  function setOpen(isOpen) {
    setVisible(box, isOpen);
    head.setAttribute('aria-expanded', String(isOpen));
    if (isOpen && !field) createSearch();
  }

  function take(choice) {
    onChoose(choice);
    field.clear();
    setOpen(false);
    head.focus();
  }

  head.addEventListener('click', () => setOpen(box.classList.contains('hidden')));
  leaveOut.addEventListener('click', () => {
    if (shown.state === 'leftOut') onChoose();
    else take(LEFT_OUT);
  });
  setOpen(false);

  return {
    name,
    element,

    /** @param {import('../lib/itineraryCheck.js').Check & { others: object[] }} check `others`: everything the search answered */
    show(check) {
      const { state, place } = check;
      const others = eachOnce(check.others);
      const isNew = shown.state !== state;
      shown = check;
      head.dataset.state = state;
      answer.textContent = answerText(check);
      hint.textContent = state === 'several' ? t('trip.checkSeveral') : '';
      leaveOut.textContent = t(state === 'leftOut' ? 'trip.checkTakeBack' : 'trip.checkLeaveOut');
      list.replaceChildren(
        ...others.map((other) => {
          const row = createPlaceRow(other, { onPick: take });
          row.firstChild.setAttribute('aria-pressed', String(isSamePlace(other, place)));
          return row;
        }),
      );
      // The others need no look.
      if (isNew && TO_LOOK_AT.includes(state)) setOpen(true);
    },

    openForAnswer() {
      setOpen(true);
      field.input.focus();
    },
  };
}
