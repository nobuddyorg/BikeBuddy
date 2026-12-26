// The last searches of this device, to be taken up again. A sign-out forgets them (offlineStore.js).
import { withSearch } from '../lib/search.js';
import { readList, writeList } from './deviceList.js';
import { setVisible } from './dom.js';
import { LAST_SEARCHES_KEY } from './offlineStore.js';
import * as dom from './searchDom.js';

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

/** Beside or below the field. @param {{ isWanted: boolean }} state while nothing is asked for yet */
export function drawLastSearches({ isWanted }) {
  const words = isWanted ? readList(LAST_SEARCHES_KEY) : [];
  setVisible(dom.lastSearches, words.length > 0);
  const key = JSON.stringify(words);
  // Drawn anew, a word would lose the focus.
  if (key === drawn) return;
  drawn = key;
  dom.lastSearchList.replaceChildren(...words.map(createLastSearch));
}
