// The page of all collections and trips. It comes with the first look at it (collectionList.js).
import { cardShelves } from '../lib/cardShelves.js';
import { CARD_ORDERS, sortedCards } from '../lib/ridden.js';
import { collectionWords } from '../lib/collectionWords.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import { createTextSpan, setVisible } from './dom.js';
import * as dom from './collectionDom.js';
import { loadCollections } from './collectionData.js';
import { createPicture } from './collectionThumb.js';
import { wireSortMenu } from './sortMenu.js';
import { offline } from './offlineState.js';
import { cardsOf } from './knownRides.js';
import { focusPlace } from './places.js';
import { createProgressBar } from './progressLine.js';
import { lazily } from './screens.js';

const t = i18n.t;

const ORDER_LABELS = {
  state: 'collections.sortState',
  changed: 'collections.sortChanged',
  name: 'sort.nameAsc',
};
const [USUAL_ORDER] = CARD_ORDERS;
const COVER_PX = 300;
// As many as fill what a phone shows at first.
const GHOSTS = 4;

let order = USUAL_ORDER;
// What the cards were built from: whatever else is drawn anew must not take one from under a finger.
let builtFrom = '';

/** @param {import('../lib/ridden.js').Card} card @param {string} label what it is, '' where that needs no saying */
function createCard(card, label) {
  const words = collectionWords({ t, locale: i18n.intlLocale() });
  const { id, kind, name, coverUrl, progress } = card;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'collection-card';
  button.dataset.testid = `${kind}-card`;
  button.dataset.collectionId = id;
  button.title = name;
  const meta = [words.dates(card), words.size(card)].filter(Boolean);
  // The spaces keep the lines apart in the button's name.
  button.append(
    createPicture({ id, coverUrl, sizePx: COVER_PX }),
    ...(label ? [createTextSpan('collection-card-kind', label), ' '] : []),
    createTextSpan('collection-card-name', name),
    ...meta.flatMap((line) => [' ', createTextSpan('collection-card-meta', line)]),
  );
  if (progress.state !== 'empty') {
    button.append(
      ' ',
      createProgressBar(progress),
      createTextSpan('collection-card-state', words.state(card)),
    );
  }
  const item = document.createElement('li');
  item.append(button);
  return item;
}

const lists = [dom.collectionCards, dom.archivedCards];
const buttons = () => lists.flatMap((list) => [...list.querySelectorAll('.collection-card')]);

/** The card of this one, else the first, else the button of the place; for a card in the closed archive its line. @param {string} collectionId */
export function focusCard(collectionId) {
  // What changed is announced already, but may not be drawn yet.
  if (state.place === 'collections') renderCollectionsPage();
  const card =
    buttons().find(({ dataset }) => dataset.collectionId === collectionId) ?? buttons()[0];
  const isPutAway = dom.archivedCards.contains(card) && !dom.archive.open;
  const target = isPutAway ? dom.archiveTitle : card;
  if (target?.offsetParent) target.focus({ preventScroll: true });
  else focusPlace();
}

/** In the place of the cards while they load, so that these come without a jump. */
function createGhost() {
  const ghost = document.createElement('li');
  ghost.className = 'collection-card collection-card-ghost';
  ghost.setAttribute('aria-hidden', 'true');
  return ghost;
}

function drawGhosts() {
  if (dom.collectionCards.childElementCount > 0) return;
  // They go with the next drawing, whatever it shows.
  builtFrom = '';
  dom.collectionCards.append(...Array.from({ length: GHOSTS }, createGhost));
}

/** @param {import('../lib/cardShelves.js').Shelves} shelves */
function draw({ isMixed, filter, open, archived }) {
  const tripLabel = isMixed && filter === 'all' ? t('collections.trip') : '';
  const key = JSON.stringify([open, archived, tripLabel, i18n.getLocale()]);
  if (key === builtFrom) return;
  builtFrom = key;
  const { activeElement } = document;
  const isCard = lists.some((list) => list.contains(activeElement));
  const focusedId = isCard ? activeElement.dataset.collectionId : '';
  const cardsFor = (cards) =>
    cards.map((card) => createCard(card, card.kind === 'trip' ? tripLabel : ''));
  dom.collectionCards.replaceChildren(...cardsFor(open));
  dom.archivedCards.replaceChildren(...cardsFor(archived));
  if (focusedId) focusCard(focusedId);
}

/** @param {import('../lib/cardShelves.js').Shelves} shelves */
function renderShelves({ isMixed, filter, open, archived }) {
  dom.collectionsTitle.classList.toggle('visually-hidden', isMixed);
  setVisible(dom.collectionsFilter, isMixed);
  for (const button of dom.filterButtons)
    button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
  dom.collectionsCount.textContent = String(open.length);
  setVisible(dom.collectionsCount, open.length > 0);
  dom.archiveTitle.textContent = t('archive.heading', { count: archived.length });
  setVisible(dom.archive, archived.length > 0);
}

const loadSuggestions = lazily(() => import('./suggestionBox.js'));
const loadYears = lazily(() => import('./yearCards.js'));

/** What the rides themselves offer: a trip that has no collection yet, and the years. */
async function renderOffers() {
  const [{ renderSuggestion }, { renderYearCards }] = await Promise.all([
    loadSuggestions(),
    loadYears(),
  ]);
  renderSuggestion();
  renderYearCards();
}

export function renderCollectionsPage() {
  const { collectionsLoaded, collectionsLoadFailed } = state;
  const cards = cardsOf([...state.trips, ...state.collections]);
  const isOffline = Boolean(offline.since());
  const isEmpty = cards.length === 0;
  const shelves = cardShelves(
    sortedCards(cards, { order, locale: i18n.getLocale() }),
    state.cardFilter,
  );
  draw(shelves);
  renderShelves(shelves);
  setVisible(dom.collectionsControls, cards.length > 1);
  setVisible(dom.collectionsOffline, isOffline);
  setVisible(dom.collectionsLoadError, collectionsLoadFailed && !isOffline);
  const isLoading = isEmpty && !collectionsLoaded && !collectionsLoadFailed;
  setVisible(dom.collectionsLoading, isLoading);
  if (isLoading) drawGhosts();
  renderOffers();
  setVisible(dom.noCollections, isEmpty && collectionsLoaded && !collectionsLoadFailed);
}

export function setup() {
  wireSortMenu({
    container: dom.collectionsSort,
    trigger: dom.collectionsSortButton,
    menu: dom.collectionsSortList,
    options: CARD_ORDERS.map((key) => ({ key, labelKey: ORDER_LABELS[key] })),
    chosen: () => order,
    onChoose(key) {
      order = key;
      renderCollectionsPage();
      dom.collectionsStatus.textContent = t(ORDER_LABELS[key]);
    },
  });
  for (const button of dom.filterButtons)
    button.addEventListener('click', () => {
      state.cardFilter = button.dataset.filter;
      renderCollectionsPage();
    });
  dom.retryCollectionsButton.addEventListener('click', loadCollections);
}
