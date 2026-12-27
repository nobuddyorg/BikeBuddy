// Looking up a place by its name or address, for the planner and the trips.
import * as i18n from './i18n.js';
import { createTextSpan } from './dom.js';
import { isMobileLayout, map, positionOf } from './map.js';
import { lookUpPlaces } from './mapServices.js';

const t = i18n.t;

// The API refuses a shorter text; the input's maxlength holds the upper limit.
const MIN_TEXT_LENGTH = 2;

const KEY_STEPS = { ArrowUp: -1, ArrowDown: 1 };

/** What tells the place from others of its name, such as "Castle · Château de …, Alsace". */
export function placeDetail({ kind, detail }) {
  const kindName = kind ? t(`planner.placeKind.${kind}`) : '';
  return [kindName, detail].filter(Boolean).join(' · ');
}

const saysNothing = () => '';

/**
 * A place that was found, as a row with a button.
 *
 * @param {{ name: string, detail: string, kind?: string }} place
 * @param {{ onPick: (place: object) => void, describe?: (place: object) => string }} use `describe` says
 *   what the place would mean here
 */
export function createPlaceRow(place, { onPick, describe = saysNothing }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'planner-place';
  button.dataset.testid = 'planner-place';
  button.append(
    createTextSpan('planner-place-name', place.name),
    createTextSpan('planner-place-detail', placeDetail(place)),
  );
  const description = describe(place);
  if (description) button.append(createTextSpan('planner-place-effect', description));
  button.addEventListener('click', () => onPick(place));
  const row = document.createElement('li');
  row.append(button);
  return row;
}

/**
 * @param {{
 *   form: HTMLFormElement, input: HTMLInputElement, button: HTMLButtonElement, status: HTMLElement,
 *   list: HTMLElement, isWaiting: () => boolean, onPick: (place: object) => void,
 *   describe?: (place: object) => string, near?: () => { lat: number, lon: number }, noneKey?: string,
 *   onList?: (places: { name: string, lat: number, lon: number }[], rows: Iterable<Element>) => void,
 * }} parts `isWaiting`: whether the rider still looks at the search when the answer comes; `near`: what
 *   places of the same name are preferred by, else the middle of the map; `noneKey`: what is said when
 *   nothing is found, if the map is not there to be tapped; `onList` hears what is listed, also when that
 *   is nothing any more
 * @returns {{ clear: () => boolean, setEnabled: (enabled: boolean) => void }} `clear` answers whether
 *   there was anything to clear
 */
export function createPlaceSearch({
  form,
  input,
  button,
  status,
  list,
  isWaiting,
  onPick,
  describe,
  near = () => positionOf(map.getCenter()),
  noneKey = 'planner.searchNone',
  onList = () => {},
}) {
  // The text being looked up; an answer to any other one is dropped.
  let pendingText = '';
  // The text whose places are listed, until it is typed in again.
  let listedText = '';

  const placeButtons = () => [...list.querySelectorAll('button')];

  // Found places are listed below, so their count is only for a screen reader.
  function showStatus(message, { listed = false } = {}) {
    status.textContent = message;
    status.classList.toggle('visually-hidden', listed);
  }

  function clearAnswer() {
    pendingText = '';
    listedText = '';
    form.classList.remove('searching');
    list.replaceChildren();
    onList([], []);
    showStatus('');
  }

  function clear() {
    const wasInUse = input.value !== '' || status.textContent !== '';
    if (list.contains(document.activeElement)) input.focus();
    input.value = '';
    clearAnswer();
    return wasInUse;
  }

  // In a dialog they stay listed, and Enter is a search again.
  function pick(place) {
    listedText = '';
    onPick(place);
  }

  function showPlaces(places) {
    if (places.length === 0) {
      showStatus(t(noneKey));
      return;
    }
    const goesToPlaces = isMobileLayout() && isWaiting();
    showStatus(t('planner.searchFound', { count: places.length }), { listed: true });
    list.replaceChildren(
      ...places.map((place) => createPlaceRow(place, { onPick: pick, describe })),
    );
    onList(places, list.children);
    if (!goesToPlaces) return;
    if (document.activeElement === button) list.querySelector('button').focus();
    // The keyboard and the sticky map leave a phone little room for the list.
    form.scrollIntoView();
  }

  async function search() {
    const text = input.value.trim();
    if (text === pendingText && text !== '') return;
    // The button and a phone's keyboard send the search again.
    const isEnter = document.activeElement === input && !isMobileLayout();
    if (isEnter && text === listedText && text !== '') {
      placeButtons()[0].click();
      return;
    }
    clearAnswer();
    if (text.length < MIN_TEXT_LENGTH) {
      showStatus(t('errors.placeInvalid'));
      return;
    }
    // Off the field, which closes the phone's keyboard; showPlaces takes the focus on from here.
    if (isMobileLayout()) button.focus();
    pendingText = text;
    showStatus(t('planner.searching'));
    form.classList.add('searching');
    const { answer, problem } = await lookUpPlaces({ text, near: near() });
    if (pendingText !== text) return;
    clearAnswer();
    if (problem) showStatus(problem);
    else showPlaces(answer.places);
    if (answer?.places.length > 0) listedText = text;
  }

  /** Down from the field into the list, and up from its first place back again. */
  function moveByArrows(event) {
    const buttons = placeButtons();
    if (!(event.key in KEY_STEPS) || buttons.length === 0) return;
    event.preventDefault();
    const stations = [input, ...buttons];
    stations[stations.indexOf(document.activeElement) + KEY_STEPS[event.key]]?.focus();
  }

  // Only submitting asks: the place service forbids search as you type.
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    search();
  });
  input.addEventListener('input', () => {
    listedText = '';
    if (input.value === '') clearAnswer();
  });
  input.addEventListener('keydown', moveByArrows);
  list.addEventListener('keydown', moveByArrows);

  return {
    clear,
    setEnabled(enabled) {
      input.disabled = !enabled;
      button.disabled = !enabled;
      if (!enabled) clear();
    },
  };
}
