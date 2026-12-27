// The search field of the trips, wherever they ask for a place.
import { createIcon } from './dom.js';
import * as i18n from './i18n.js';
import { createPlaceSearch } from './placeSearch.js';

const t = i18n.t;

const LONGEST_TEXT = 200;

function createInput(label) {
  const input = document.createElement('input');
  Object.assign(input, {
    type: 'search',
    className: 'tour-search',
    enterKeyHint: 'search',
    maxLength: LONGEST_TEXT,
    autocomplete: 'off',
    placeholder: label,
  });
  input.dataset.testid = 'place-input';
  input.setAttribute('aria-label', label);
  return input;
}

function createStatus() {
  const status = document.createElement('p');
  status.className = 'planner-search-status';
  status.dataset.testid = 'place-status';
  status.setAttribute('role', 'status');
  return status;
}

/**
 * Puts a search field with its answers into a container of the page.
 *
 * @param {{ container: HTMLElement, label: string, onPick: (place: { name: string, detail: string,
 *   lat: number, lon: number }) => void, describe?: (place: object) => string,
 *   near?: () => { lat: number, lon: number }, noneKey?: string,
 *   onList?: Parameters<typeof createPlaceSearch>[0]['onList'] }} field `label` is ready to show;
 *   `onPick` hears of the tap on one that was found, which stays listed until `clear`; the others as for
 *   placeSearch.js, but most fields are in a dialog, which covers the map
 * @returns {{ input: HTMLInputElement, clear: () => boolean }}
 */
export function createPlaceField({ container, label, ...answers }) {
  const input = createInput(label);
  const button = document.createElement('button');
  button.type = 'submit';
  button.className = 'btn btn-secondary icon-btn';
  button.dataset.testid = 'place-search';
  button.title = t('planner.search');
  button.setAttribute('aria-label', t('planner.search'));
  button.append(createIcon('search'));

  const form = document.createElement('form');
  form.className = 'planner-search';
  form.setAttribute('role', 'search');
  form.append(input, button);

  const status = createStatus();
  const list = document.createElement('ul');
  list.className = 'planner-places';
  list.setAttribute('aria-label', t('planner.resultsAria'));
  container.replaceChildren(form, status, list);

  const { clear } = createPlaceSearch({
    form,
    input,
    button,
    status,
    list,
    noneKey: 'planner.searchNoneHere',
    ...answers,
    isWaiting: () => form.contains(document.activeElement),
  });
  return { input, clear };
}
