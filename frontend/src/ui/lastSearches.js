// The last searches of this device, to be taken up again. A sign-out forgets them (offlineStore.js).
import { withSearch } from '../lib/search.js';
import * as i18n from './i18n.js';
import { readList, writeList } from './deviceList.js';
import { setVisible } from './dom.js';
import { LAST_SEARCHES_KEY } from './offlineStore.js';
import * as dom from './searchDom.js';
import { createNewestRows } from './searchResults.js';
import { state } from './state.js';

let drawn = '';

/** @param {string} word */
export function rememberSearch(word) {
  writeList(LAST_SEARCHES_KEY, withSearch(readList(LAST_SEARCHES_KEY), word));
}

function createLastSearch(word) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'search-row';
  button.dataset.testid = 'last-search';
  button.dataset.word = word;
  button.textContent = word;
  const item = document.createElement('li');
  item.append(button);
  return item;
}

/** Beside or below the field. @param {{ isWanted: boolean, isScreen: boolean }} state while nothing is asked for yet */
export function drawLastSearches({ isWanted, isScreen }) {
  const words = isWanted ? readList(LAST_SEARCHES_KEY) : [];
  // Beside the rail the list with them stands below.
  const showsNewest = isWanted && isScreen && words.length === 0 && state.tours.length > 0;
  setVisible(dom.lastSearches, words.length > 0 || showsNewest);
  const key = JSON.stringify([words, showsNewest ? state.tours : []]);
  // Drawn anew, a word would lose the focus.
  if (key === drawn) return;
  drawn = key;
  dom.lastSearchesTitle.textContent = i18n.t(showsNewest ? 'search.newest' : 'search.last');
  dom.lastSearchList.replaceChildren(
    ...(showsNewest ? createNewestRows() : words.map(createLastSearch)),
  );
}
