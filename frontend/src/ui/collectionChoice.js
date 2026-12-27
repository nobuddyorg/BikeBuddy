// The dialog that puts planned routes and rides into the open collection: both lists with a tick for each.
import { idsHeldIn } from '../lib/collectionSummaries.js';
import { MAX_COLLECTION_ITEMS } from '../lib/collectionItems.js';
import { formatDate, formatDistance } from '../lib/format.js';
import { plansInOrder } from '../lib/plans.js';
import { createSearch } from '../lib/search.js';
import { idsBetween, tabAfterKey } from '../lib/sidebarView.js';
import { DEFAULT_SORT, inOrder } from '../lib/tours.js';
import * as i18n from './i18n.js';
import * as dom from './collectionDom.js';
import { removeItems } from './collectionItemRemoval.js';
import { changeCollection, heldCollection, whenCollectionChanges } from './collectionSaving.js';
import { createTextSpan, isHidden, setVisible } from './dom.js';
import { PLANS_CHANGED, TOURS_CHANGED, whenAnnounced } from './events.js';
import { localToday } from './localToday.js';
import { closeModal, openModal, wireModalClose } from './modal.js';
import { createSaveStatus } from './saveStatus.js';
import { state } from './state.js';

const t = i18n.t;

const saveStatus = createSaveStatus(dom.itemsStatus);

let collectionId = '';
let onAdded = () => {};
let hasAdded = false;
let shownTab = 'planned';
// What the rows were built from: whatever else is drawn anew must not take one from under a finger.
let builtFrom = '';
// Of these rows the one clicked last, and whether Shift takes all from it to the next one.
let lastClickedId = '';
let isRun = false;
// Each list as the search looks through it; anew once it may have changed.
let searches = new Map();

const isOpen = () => !isHidden(dom.collectionItemsModal);
const heldIds = () => idsHeldIn(heldCollection(collectionId).queue.status().document);

const joined = (...parts) => parts.filter(Boolean).join(' · ');
const distanceOf = (km) => (km ? formatDistance(km, i18n.intlLocale()) : '');

const LISTS = {
  planned: {
    button: dom.plannedItemsTab,
    operation: (planIds) => ({ planIds }),
    lists: () => ({ tours: [], plans: state.plans }),
    sorted: (order) => plansInOrder(state.plans, order),
    row: ({ id, name, distanceKm }) => ({
      id,
      name,
      meta: joined(distanceOf(distanceKm), t('collection.rowPlanned')),
    }),
    emptyKey: () => (state.plansLoadFailed ? 'plans.loadError' : 'plans.empty'),
  },
  done: {
    button: dom.riddenItemsTab,
    operation: (tourIds) => ({ tourIds }),
    lists: () => ({ tours: state.tours, plans: [] }),
    sorted: (order) => inOrder(state.tours, order),
    row: ({ id, name, createdAt, distance }) => ({
      id,
      name,
      meta: joined(formatDate(createdAt, i18n.intlLocale()), distanceOf(distance)),
    }),
    emptyKey: () => (state.toursLoadFailed ? 'sidebar.loadError' : 'sidebar.noToursYet'),
  },
};

function renderTicks() {
  const held = heldIds();
  for (const checkbox of dom.itemsList.querySelectorAll('input')) {
    checkbox.checked = held.includes(checkbox.value);
  }
}

function showProblem(problem) {
  dom.itemsError.textContent = problem;
  setVisible(dom.itemsError, problem !== '');
}

/** Before the change it leads to. */
function noteClick(event) {
  const checkbox = event.target.closest('label')?.querySelector('input');
  if (event.target === checkbox) isRun = event.shiftKey;
  if (!checkbox || event.target === checkbox || !event.shiftKey) return;
  // Firefox does nothing on a label with Shift held.
  event.preventDefault();
  checkbox.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
}

/** That one, or with Shift all from the one clicked last. @param {string} id */
function clickedIds(id) {
  const ids = [...dom.itemsList.querySelectorAll('input')].map(({ value }) => value);
  const clicked = isRun ? idsBetween(ids, { from: lastClickedId, to: id }) : [id];
  lastClickedId = id;
  return clicked;
}

/** Each click saves by itself. */
function toggle({ target: { value, checked } }) {
  showProblem('');
  const held = heldIds();
  const itemIds = clickedIds(value).filter((id) => held.includes(id) !== checked);
  if (!checked) {
    removeItems({ collectionId, itemIds, onUndone: () => isOpen() && renderTicks() });
    return;
  }
  const isAdded = changeCollection(collectionId, {
    kind: 'add',
    ...LISTS[shownTab].operation(itemIds),
  });
  hasAdded ||= isAdded;
  if (!isAdded) showProblem(t('collection.full', { count: MAX_COLLECTION_ITEMS }));
  renderTicks();
}

function createRow({ id, name, meta }) {
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.value = id;
  const text = document.createElement('span');
  text.className = 'item-choice-text';
  text.append(
    createTextSpan('item-choice-name', name),
    ' ',
    createTextSpan('item-choice-meta', meta),
  );
  const label = document.createElement('label');
  label.className = 'collection-choice';
  label.dataset.testid = 'item-choice';
  label.append(checkbox, text);
  const row = document.createElement('li');
  row.append(label);
  return row;
}

const NO_HITS = { done: 0, planned: 0, collections: 0 };

function prepareSearch({ lists, sorted }) {
  const order = { sort: DEFAULT_SORT, locale: i18n.intlLocale() };
  const all = sorted(order);
  const byId = new Map(all.map((item) => [item.id, item]));
  return { all, byId, find: createSearch({ ...lists(), collections: [], ...order }) };
}

/** Those of the shown list that the search finds, or all of them. @param {string} word */
function itemsFor(word) {
  if (!searches.has(shownTab)) searches.set(shownTab, prepareSearch(LISTS[shownTab]));
  const { all, byId, find } = searches.get(shownTab);
  const found = find({ word, filters: [], today: localToday(), most: NO_HITS });
  return { all, items: found.isAsked ? found[shownTab].ids.map((id) => byId.get(id)) : all };
}

function renderList() {
  const list = LISTS[shownTab];
  const word = dom.itemsSearchInput.value;
  const { all, items } = itemsFor(word);
  const rows = items.map(list.row);
  const key = JSON.stringify([shownTab, rows]);
  if (key !== builtFrom) {
    builtFrom = key;
    lastClickedId = '';
    dom.itemsList.replaceChildren(...rows.map(createRow));
    dom.itemsPanel.scrollTop = 0;
  }
  renderTicks();
  const none = () =>
    all.length > 0 ? t('search.nothing', { word: word.trim() }) : t(list.emptyKey());
  dom.itemsNone.textContent = rows.length === 0 ? none() : '';
  setVisible(dom.itemsNone, rows.length === 0);
}

function showTab(tab) {
  shownTab = tab;
  for (const [name, { button }] of Object.entries(LISTS)) {
    button.setAttribute('aria-selected', String(name === tab));
    button.tabIndex = name === tab ? 0 : -1;
  }
  dom.itemsPanel.setAttribute('aria-labelledby', LISTS[tab].button.id);
  renderList();
}

function moveByKey(event) {
  const tab = tabAfterKey(shownTab, event);
  if (!tab) return;
  event.preventDefault();
  showTab(tab);
  LISTS[tab].button.focus();
}

function close() {
  closeModal(dom.collectionItemsModal);
  saveStatus.clear();
  if (hasAdded) onAdded();
}

/**
 * @param {{ collectionId: string, onAdded: () => void }} choice of a collection that is held; `onAdded`
 *   hears that the dialog closed after something was added
 */
export function openItemChoice(choice) {
  ({ collectionId, onAdded } = choice);
  hasAdded = false;
  builtFrom = '';
  searches = new Map();
  dom.collectionItemsCount.textContent = heldCollection(collectionId).queue.status().document.name;
  dom.itemsSearchInput.value = '';
  showProblem('');
  showTab(state.sidebarTab);
  openModal(dom.collectionItemsModal, close);
  LISTS[shownTab].button.focus();
}

whenCollectionChanges((changedId) => {
  if (!isOpen() || changedId !== collectionId || !heldCollection(collectionId)) return;
  renderTicks();
  const { queue, mergeKey } = heldCollection(collectionId);
  saveStatus.render({ ...queue.status(), mergeKey });
});
for (const change of [PLANS_CHANGED, TOURS_CHANGED]) {
  whenAnnounced(change, () => {
    searches = new Map();
    if (isOpen() && heldCollection(collectionId)) renderList();
  });
}
// Before app.js, whose Escape knows nothing of what follows an addition.
dom.collectionItemsModal.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  event.preventDefault();
  close();
});
dom.itemsList.addEventListener('click', noteClick);
dom.itemsList.addEventListener('mousedown', (event) => {
  // Shift would mark the text from the last click to here.
  if (event.shiftKey) event.preventDefault();
});
dom.itemsList.addEventListener('change', toggle);
dom.itemsSearchInput.addEventListener('input', renderList);
dom.itemsTabs.addEventListener('keydown', moveByKey);
for (const [tab, { button }] of Object.entries(LISTS)) {
  button.addEventListener('click', () => showTab(tab));
}
wireModalClose({
  modal: dom.collectionItemsModal,
  closeButton: dom.closeItemsButton,
  onClose: close,
});
