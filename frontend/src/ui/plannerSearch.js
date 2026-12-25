import * as dom from './dom.js';
import { isMobileLayout } from './map.js';
import { createPlaceSearch } from './placeSearch.js';
import { scrollArea } from './plannerScroll.js';

let search;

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

/** @returns {boolean} whether there was anything to clear */
export const clearSearch = () => search.clear();

/** A full route takes no further place. */
export const setSearchEnabled = (enabled) => search.setEnabled(enabled);

// On a phone the search field would bring the keyboard up over the map.
export function focusAfterPick() {
  const target =
    isMobileLayout() || dom.plannerSearchInput.disabled ? dom.plannerTitle : dom.plannerSearchInput;
  target.focus();
}

export function setupPlannerSearch({ onPick }) {
  search = createPlaceSearch({
    form: dom.plannerSearchForm,
    input: dom.plannerSearchInput,
    button: dom.plannerSearchButton,
    status: dom.plannerSearchStatus,
    list: dom.plannerPlaces,
    isWaiting: isWaitingAtSearch,
    onPick,
  });
}
