// What the rider looks for, and the answer to it out of the lists that are loaded.
import { createSearch } from '../lib/search.js';
import { toursInView } from '../lib/tours.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import { inViewCheckbox, searchInput } from './dom.js';
import { searchFilters } from './searchDom.js';
import { cardsOf } from './knownRides.js';
import { localToday } from './localToday.js';
import { listFollowsMap, mapBoundsPlain } from './map.js';

// A phone draws them while the rider types.
const MOST_ROWS = 30;
const FEW_OF_EACH = { done: MOST_ROWS, planned: MOST_ROWS, collections: MOST_ROWS };

let most = FEW_OF_EACH;
/** The lists as they were last looked through; anew once they may have changed. */
let prepared;

function prepare() {
  const { tours, plans, trips, collections, sort } = state;
  const cards = cardsOf([...trips, ...collections]);
  const inView = listFollowsMap() ? toursInView(tours, mapBoundsPlain()) : tours;
  const locale = i18n.intlLocale();
  return { cards, find: createSearch({ tours: inView, plans, collections: cards, sort, locale }) };
}

export const forgetLists = () => {
  prepared = undefined;
};

const chosenFilters = () =>
  searchFilters.filter(({ checked }) => checked).map(({ value }) => value);

/** Whether the results may lack something because of a filter, the one beside the map included. */
export const isNarrowed = () => chosenFilters().length > 0 || listFollowsMap();

export function dropFilters() {
  for (const filter of searchFilters) filter.checked = false;
  inViewCheckbox.checked = false;
  state.filterInView = false;
}

/** Whether more is typed or ticked than was taken over. */
export const isChanged = () => searchInput.value !== state.search || chosenFilters().length > 0;

/** Takes over what is typed and ticked. */
export function readQuery() {
  state.search = searchInput.value;
  most = FEW_OF_EACH;
}

export function clearQuery() {
  searchInput.value = '';
  for (const filter of searchFilters) filter.checked = false;
  readQuery();
}

/** @param {string} kind of results, of which every one is to be shown from now on */
export function showAll(kind) {
  most = { ...most, [kind]: Infinity };
}

const NONE = { ids: [], hits: [] };
export const NOTHING_ASKED = { isAsked: false, done: NONE, planned: NONE, collections: NONE };

/** What is found, with the cards of the collections and trips. */
export function ask() {
  const filters = chosenFilters();
  if (state.search.trim() === '' && filters.length === 0)
    return { found: NOTHING_ASKED, cards: [] };
  prepared ??= prepare();
  const { cards, find } = prepared;
  return { found: find({ word: state.search, filters, today: localToday(), most }), cards };
}

/** The two lists show only what was found, if anything was asked for. */
export function leaveOut({ isAsked, done, planned }) {
  const ids = new Set([...done.ids, ...planned.ids]);
  const others = isAsked ? [...state.tours, ...state.plans].filter(({ id }) => !ids.has(id)) : [];
  state.leftOut = new Set(others.map(({ id }) => id));
}
