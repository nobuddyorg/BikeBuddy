// What the search says besides its results: that there are none, that it still waits for a list, or that one
// could not be loaded.
import * as i18n from './i18n.js';
import { state } from './state.js';
import { setVisible } from './dom.js';
import * as dom from './searchDom.js';
import { offline } from './offlineState.js';
import { isNarrowed } from './searchQuery.js';
import { drawResults } from './searchResults.js';

const t = i18n.t;

function failures() {
  if (offline.since()) return ['offline.onlyTrip'];
  return [
    ...(state.toursLoadFailed ? ['sidebar.loadError'] : []),
    ...(state.plansLoadFailed ? ['plans.loadError'] : []),
    ...(state.collectionsLoadFailed ? ['collections.loadError'] : []),
  ];
}

const isLoading = () =>
  state.loadingTours ||
  !(state.plansLoaded || state.plansLoadFailed) ||
  !(state.collectionsLoaded || state.collectionsLoadFailed);

function createNote(key) {
  const note = document.createElement('p');
  note.className = 'place-note';
  note.textContent = t(key);
  return note;
}

const countOf = ({ done, planned, collections }) =>
  [done, planned, collections].reduce((sum, { ids }) => sum + ids.length, 0);

/** Why there is nothing: '' where there is nothing to say. */
function missText(count) {
  if (count > 0 || isLoading() || failures().length > 0) return '';
  return isNarrowed()
    ? t('search.nothingFiltered')
    : t('search.nothing', { word: state.search.trim() });
}

/** The outcome in a word, for a screen reader. */
export function outcomeText(found) {
  const count = countOf(found);
  if (count === 0 && isLoading()) return '';
  if (count === 0 && failures().length > 0)
    return failures()
      .map((key) => t(key))
      .join(' ');
  return missText(count) || t('search.found', { count });
}

export function drawOutcome({ found, cards }) {
  const count = countOf(found);
  const miss = missText(count);
  drawResults(found, cards);
  dom.searchNothing.textContent = miss;
  setVisible(dom.searchNothing, miss !== '');
  setVisible(dom.withoutFiltersButton, miss !== '' && isNarrowed());
  setVisible(dom.emptySearchButton, miss !== '' && !isNarrowed());
  setVisible(dom.searchLoading, count === 0 && isLoading());
  dom.searchFailures.replaceChildren(...failures().map(createNote));
}
