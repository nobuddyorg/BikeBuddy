// The search over all lists. Beside the rail its field stands above them, and what is found takes their
// place; on a phone it is a screen of its own, under whatever is opened from it, so Back leads to it as
// it was.
import { debounce } from '../lib/debounce.js';
import { state } from './state.js';
import { searchInput, searchScreen, setVisible, sidebar, sidebarTabs, toursPage } from './dom.js';
import * as dom from './searchDom.js';
import { openCollection } from './collectionList.js';
import {
  announce,
  LISTS_REDRAWN,
  NEW_PLAN_SAVING,
  PLANS_CHANGED,
  TOURS_CHANGED,
  whenAnnounced,
} from './events.js';
import { isMobileLayout, whenLayoutChanges } from './map.js';
import { focusPlace } from './places.js';
import { showPlan } from './planCardEntry.js';
import { openLayers, pushLayer, releaseLayer, syncUrl, whenLayersChange } from './router.js';
import {
  ask,
  clearQuery,
  dropFilters,
  forgetLists,
  isChanged,
  leaveOut,
  NOTHING_ASKED,
  readQuery,
  showAll,
} from './searchQuery.js';
import { drawLastSearches, rememberSearch } from './lastSearches.js';
import { drawOutcome, outcomeText } from './searchOutcome.js';
import { hitRows, rowOfHit } from './searchResults.js';
import { enterSelectMode } from './selectMode.js';
import { closeDetailPanel, selectTour } from './tourPanel.js';

// The lists, the address and the ears of a screen reader wait for typing to pause.
const PAUSE_MS = 200;

/** Whether it is the screen of a phone. */
let isOpen = false;
let opener;
let listScrolledTo = 0;
/** Beside the rail, whether the last searches hang below the field. */
let isOffering = false;
/** The lists are drawn anew for the search itself, which has its answer. */
let isOwnRedraw = false;
/** What was opened from here lies on top of so many layers; its row has the focus again once it is gone. */
const NOTHING = { id: '', depth: 0, isOnTop: false };
let opened = NOTHING;

function showScreen({ below }) {
  isOpen = true;
  listScrolledTo = window.scrollY;
  sidebar.classList.add('search-open');
  window.scrollTo(0, 0);
  pushLayer(closeSearch, { below });
}

function leaveScreen() {
  isOpen = false;
  sidebar.classList.remove('search-open');
  releaseLayer(closeSearch);
}

// Asked for on a phone, it is the screen: also from the address, or once the phone is upright again.
function matchLayout(isAsked) {
  const isScreen = isMobileLayout() && Boolean(state.user);
  if (isOpen && !isScreen) leaveScreen();
  if (!isOpen && isAsked && isScreen) showScreen({ below: openLayers().length });
}

const say = debounce((text) => {
  if (dom.searchStatus.textContent !== text) dom.searchStatus.textContent = text;
}, PAUSE_MS);

const redrawLists = debounce(() => {
  syncUrl();
  isOwnRedraw = true;
  announce(PLANS_CHANGED);
  announce(TOURS_CHANGED);
  isOwnRedraw = false;
}, PAUSE_MS);

function render() {
  const { found, cards } = ask();
  matchLayout(found.isAsked);
  // Selected are the rows of a list, of those that the search leaves.
  const showsResults = found.isAsked && Boolean(state.user) && (isOpen || !state.selectMode);
  toursPage.classList.toggle('searching', showsResults);
  setVisible(dom.searchBody, showsResults);
  if (showsResults) drawOutcome({ found, cards });
  const { size } = state.leftOut;
  leaveOut(showsResults ? NOTHING_ASKED : found);
  // Selecting has begun or ended, which draws one of the lists alone.
  if (state.leftOut.size !== size) redrawLists();
  drawLastSearches({ isWanted: !found.isAsked && (isOpen || isOffering) });
  say(found.isAsked && state.user ? outcomeText(found) : '');
}

function changeQuery(change) {
  change();
  state.page = 1;
  render();
  redrawLists();
}

const OPENERS = {
  done: (id) => (id === state.selectedTourId ? closeDetailPanel() : selectTour(id)),
  planned: showPlan,
  collections: openCollection,
};

async function openHit(row) {
  const { hitId: id, kind } = row.dataset;
  // Another ride in the panel of the one before takes its place, also on the way back.
  opened = opened.isOnTop ? { ...opened, id } : { id, depth: openLayers().length, isOnTop: false };
  rememberSearch(state.search);
  row.setAttribute('aria-busy', 'true');
  try {
    await OPENERS[kind](id);
  } finally {
    row.removeAttribute('aria-busy');
    if (!opened.isOnTop) opened = NOTHING;
  }
}

/** Back in the search, unless the rider is there already: at what was opened, or where that is gone at the first row. */
function returnFocus(id) {
  if (dom.searchBody.offsetParent === null || searchScreen.contains(document.activeElement)) return;
  const row = rowOfHit(id) ?? hitRows()[0];
  if (row) row.focus({ preventScroll: true });
  else if (isOpen) dom.closeSearchButton.focus();
}

function noticeReturn() {
  const { id, depth, isOnTop } = opened;
  if (id === '') return;
  const isStillThere = openLayers().length > depth;
  opened = { id, depth, isOnTop: isStillThere };
  if (!isOnTop || isStillThere) return;
  opened = NOTHING;
  // Whatever has closed gives the focus to its own row first.
  queueMicrotask(() => returnFocus(id));
}

function closeSearch() {
  leaveScreen();
  changeQuery(clearQuery);
  window.scrollTo(0, listScrolledTo);
  if (opener?.offsetParent) opener.focus({ preventScroll: true });
  else focusPlace();
}

/** On a phone. @param {HTMLElement} button that has the focus back in the end */
export function openSearch(button) {
  if (isOpen) return;
  opener = button;
  showScreen({ below: 0 });
  render();
  searchInput.focus();
}

function searchAgain(word) {
  changeQuery(() => {
    searchInput.value = word;
    readQuery();
  });
  searchInput.focus();
}

/** @param {string} kind of results @param {number} shown how many of them are there already */
function showRest(kind, shown) {
  showAll(kind);
  render();
  const rows = hitRows().filter(({ dataset }) => dataset.kind === kind);
  rows[shown].focus({ preventScroll: true });
}

function pressRow({ target }) {
  const button = target.closest('button');
  const { hitId, word, more } = button?.dataset ?? {};
  if (hitId) openHit(button);
  if (word) searchAgain(word);
  if (more) showRest(more, button.parentElement.querySelectorAll('.search-row').length);
}

const STEPS = { ArrowDown: 1, ArrowUp: -1 };

function moveByKey(event) {
  const stops = [searchInput, ...searchScreen.querySelectorAll('.search-row')].filter(
    ({ offsetParent }) => offsetParent !== null,
  );
  const at = stops.indexOf(document.activeElement);
  const next = at === -1 ? undefined : stops[at + STEPS[event.key]];
  if (!next) return;
  event.preventDefault();
  next.focus();
}

// Escape leaves the screen of a phone; beside the rail it first empties the search.
function handleEscape(event) {
  if (isOpen) {
    event.preventDefault();
    closeSearch();
  } else if (toursPage.classList.contains('searching')) {
    event.preventDefault();
    changeQuery(clearQuery);
    searchInput.focus();
  } else offer(false);
}

function handleKey(event) {
  if (event.key === 'Escape') handleEscape(event);
  else if (event.key in STEPS) moveByKey(event);
}

function offer(isWanted) {
  if (isOffering === isWanted) return;
  isOffering = isWanted;
  render();
}

// A tab shows all of its list. While rows are selected it is the way to those of the other list that the
// search leaves.
function followTabs() {
  let wasSelecting = false;
  const noteSelecting = () => {
    wasSelecting = state.selectMode;
  };
  const leaveResults = () => {
    if (state.leftOut.size === 0 && !toursPage.classList.contains('searching')) return;
    if (wasSelecting) enterSelectMode();
    else changeQuery(clearQuery);
  };
  for (const type of ['click', 'keydown']) {
    sidebarTabs.addEventListener(type, noteSelecting, { capture: true });
  }
  sidebarTabs.addEventListener('click', ({ target }) => {
    if (target.closest('[role="tab"]')) leaveResults();
  });
  sidebarTabs.addEventListener('keydown', (event) => {
    if (event.defaultPrevented) leaveResults();
  });
}

function followLists() {
  whenAnnounced(LISTS_REDRAWN, () => {
    if (isOwnRedraw) return;
    forgetLists();
    render();
  });
  // An older search must not hide the new plan.
  whenAnnounced(NEW_PLAN_SAVING, () => changeQuery(clearQuery));
  whenLayoutChanges(render);
  whenLayersChange(noticeReturn);
}

export function setup() {
  searchScreen.addEventListener('input', () => changeQuery(readQuery));
  searchScreen.addEventListener('keydown', handleKey);
  searchInput.addEventListener('focus', () => offer(true));
  searchScreen.addEventListener('focusout', ({ relatedTarget }) => {
    if (!searchScreen.contains(relatedTarget)) offer(false);
  });
  // Safari gives a pressed button no focus: the list would close under the pointer.
  dom.lastSearches.addEventListener('pointerdown', (event) => event.preventDefault());
  for (const rows of [dom.lastSearches, dom.searchResults])
    rows.addEventListener('click', pressRow);
  dom.searchForm.addEventListener('submit', () => {
    rememberSearch(state.search);
    // The keyboard makes way for what it has found.
    if (isMobileLayout()) searchInput.blur();
  });
  dom.searchClearButton.addEventListener('click', () => searchAgain(''));
  dom.withoutFiltersButton.addEventListener('click', () => {
    changeQuery(() => {
      dropFilters();
      readQuery();
    });
    searchInput.focus();
  });
  dom.closeSearchButton.addEventListener('click', closeSearch);
  followTabs();
  followLists();
  isOffering = document.activeElement === searchInput;
  // Typed or ticked before this was there; what stands in the address is known already.
  if (isChanged()) changeQuery(readQuery);
  else render();
}
