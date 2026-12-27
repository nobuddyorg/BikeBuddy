// The search in a dialog that lets the rider choose one ride.
import { createSearch } from '../lib/search.js';
import { DEFAULT_SORT } from '../lib/tours.js';
import * as i18n from './i18n.js';
import { localToday } from './localToday.js';

const NO_HITS = { done: 0, planned: 0, collections: 0 };

/** @param {object[]} tours @returns {(word: string) => object[]} those it finds in their order, or all of them */
export function createRideSearch(tours) {
  const account = { tours, plans: [], collections: [] };
  const find = createSearch({ ...account, sort: DEFAULT_SORT, locale: i18n.intlLocale() });
  return (word) => {
    const { isAsked, done } = find({ word, filters: [], today: localToday(), most: NO_HITS });
    return isAsked ? tours.filter(({ id }) => done.ids.includes(id)) : tours;
  };
}
