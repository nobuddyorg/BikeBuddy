// What the search has found, drawn under its headings: each row with what a rider tells it by, and why it
// is there where the name does not say so.
import { collectionWords } from '../lib/collectionWords.js';
import { formatCount, formatDate, formatDistance, formatDuration } from '../lib/format.js';
import { DEFAULT_SORT, inOrder, matchRuns } from '../lib/tours.js';
import * as i18n from './i18n.js';
import { searchScreen } from './dom.js';
import { state } from './state.js';
import { openCardId } from './routes.js';
import { searchResults } from './searchDom.js';

const t = i18n.t;

const MOST_NEWEST = 5;

const HEADINGS = {
  done: 'sidebar.tabDone',
  planned: 'sidebar.tabPlanned',
  collections: 'nav.collections',
};

// What the rows were built from: whatever else is drawn anew must not take one from under a finger.
let builtFrom = '';

/** @param {{ text: string, indices?: number[] }} part textContent only: names are user-supplied */
const runsOf = ({ text, indices = [] }) =>
  matchRuns(text, indices).map((run) => {
    const element = document.createElement(run.matched ? 'mark' : 'span');
    element.textContent = run.text;
    return element;
  });

const plain = (text) => ({ text });
const dated = (text, isDated) => ({
  text,
  indices: isDated ? Array.from(text, (_, index) => index) : [],
});

/** "via Kronberg im Taunus", the words marked. */
function viaPlace({ text, indices }) {
  const sentence = t('search.via', { place: text });
  const shift = sentence.indexOf(text);
  return { text: sentence, indices: indices.map((index) => index + shift) };
}

function tellTour({ id, isDated }) {
  const { createdAt, distance } = state.tours.find((tour) => tour.id === id);
  const locale = i18n.intlLocale();
  return [dated(formatDate(createdAt, locale), isDated), plain(formatDistance(distance, locale))];
}

// A plan saved while no route was found has no figures.
function tellPlan({ id, place }) {
  const { distanceKm, durationSeconds } = state.plans.find((plan) => plan.id === id);
  const locale = i18n.intlLocale();
  const figures = [formatDistance(distanceKm, locale), formatDuration(durationSeconds, locale)];
  return [
    ...(distanceKm === undefined ? [] : figures.map(plain)),
    ...(place.text ? [viaPlace(place)] : []),
  ];
}

const tellCollectionFrom = (cards) => (hit) => {
  const card = cards.find(({ id }) => id === hit.id);
  const words = collectionWords({ t, locale: i18n.intlLocale() });
  return [
    dated(words.dates(card), hit.isDated),
    plain(words.size(card)),
    plain(words.state(card)),
    hit.place,
  ].filter(({ text }) => text !== '');
};

function createRow({ id, kind, name, meta, excerpt }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'search-row';
  button.dataset.testid = 'search-hit';
  Object.assign(button.dataset, { hitId: id, kind });
  const lines = [
    { className: 'search-row-name', parts: [name] },
    { className: 'search-row-excerpt', parts: excerpt.text ? [excerpt] : [] },
    { className: 'search-row-meta', parts: meta },
  ];
  for (const { className, parts } of lines.filter((line) => line.parts.length > 0)) {
    const line = document.createElement('span');
    line.className = className;
    line.dataset.testid = className.replace('row', 'hit');
    line.append(
      ...parts.flatMap((part, index) => [...(index > 0 ? [' · '] : []), ...runsOf(part)]),
    );
    // The space keeps the lines apart in the button's name.
    button.append(line, ' ');
  }
  const item = document.createElement('li');
  item.append(button);
  return item;
}

function createMoreButton({ kind, count }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'search-more';
  button.dataset.testid = 'search-more';
  button.dataset.more = kind;
  button.textContent = t('search.showAll', { total: formatCount(count, i18n.intlLocale()) });
  return button;
}

function createGroup({ kind, count, rows }) {
  const heading = document.createElement('h3');
  heading.textContent = `${t(HEADINGS[kind])} ${formatCount(count, i18n.intlLocale())}`;
  const list = document.createElement('ul');
  list.append(...rows.map(createRow));
  const group = document.createElement('section');
  group.dataset.testid = 'search-group';
  group.append(heading, list, ...(count > rows.length ? [createMoreButton({ kind, count })] : []));
  return group;
}

/** The newest rides, for whoever has not searched yet. */
export const createNewestRows = () =>
  inOrder(state.tours, { sort: DEFAULT_SORT, locale: i18n.intlLocale() })
    .slice(0, MOST_NEWEST)
    .map(({ id, name }) =>
      createRow({
        id,
        kind: 'done',
        name: plain(name),
        excerpt: plain(''),
        meta: tellTour({ id }),
      }),
    );

export const hitRows = () => [...searchScreen.querySelectorAll('[data-hit-id]')];

/** @param {string} id of a ride, a plan or a collection */
export const rowOfHit = (id) => hitRows().find(({ dataset }) => dataset.hitId === id);

function markOpenHit() {
  for (const row of hitRows()) {
    if (row.dataset.hitId === openCardId()) row.setAttribute('aria-current', 'true');
    else row.removeAttribute('aria-current');
  }
}

function drawGroups(groups) {
  const key = JSON.stringify([groups, i18n.intlLocale()]);
  if (key === builtFrom) return;
  builtFrom = key;
  const { hitId } = document.activeElement.dataset;
  searchResults.replaceChildren(...groups.map(createGroup));
  if (hitId) rowOfHit(hitId)?.focus({ preventScroll: true });
}

/** @param {Record<string, import('../lib/search.js').Found>} found @param {import('../lib/ridden.js').Card[]} cards of the collections and trips */
export function drawResults(found, cards) {
  const tell = { done: tellTour, planned: tellPlan, collections: tellCollectionFrom(cards) };
  const groups = Object.keys(HEADINGS)
    .map((kind) => ({
      kind,
      count: found[kind].ids.length,
      rows: found[kind].hits.map((hit) => ({
        ...hit,
        kind,
        meta: tell[kind](hit),
      })),
    }))
    .filter(({ count }) => count > 0);
  drawGroups(groups);
  // Not part of what is drawn: rows made anew on the way back would lose where the page stood.
  markOpenHit();
}
