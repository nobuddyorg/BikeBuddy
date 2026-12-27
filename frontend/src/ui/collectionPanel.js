// An open collection: its panel in the place of the list, what it holds in its colours on the map.
import * as i18n from './i18n.js';
import { state } from './state.js';
import {
  PLAN_CLOSED,
  PLANS_CHANGED,
  TOUR_CLOSED,
  TOURS_CHANGED,
  TOURS_LOADED,
  whenAnnounced,
} from './events.js';
import { hideElement, setVisible, showElement } from './dom.js';
import * as dom from './collectionDom.js';
import { selectLine } from './lineSelection.js';
import { collapseMap } from './mapExpand.js';
import { closeAllModals, currentOpenModal } from './modal.js';
import { createPanelFrame } from './panelFrame.js';
import { openCardId } from './routes.js';
import { lazily } from './screens.js';
import { selectTour } from './tourPanel.js';
import { writeAboutRide } from './collectionForms.js';
import { clearHead, renderHead, renderName } from './collectionHead.js';
import { renderHighlights } from './collectionHighlights.js';
import { removeItems } from './collectionItemRemoval.js';
import { clearItems, drawItems, forgetFit, showItems } from './collectionMap.js';
import { forgetLookBack, renderLookBack, renderRule } from './collectionLookBack.js';
import { renderCollectionMenu, setupCollectionMenu } from './collectionMenu.js';
import {
  describeItem,
  focusRide,
  focusRideAt,
  indexOfItem,
  markItem,
  markRow,
  renderRows,
} from './collectionRides.js';
import { focusCard } from './collectionsPage.js';
import {
  changeCollection,
  dropCollection,
  heldCollection,
  holdCollection,
  viewOf,
  whenCollectionChanges,
} from './collectionSaving.js';
import { createSaveStatus } from './saveStatus.js';
import { summaryOf } from './collectionSummaries.js';
import { isPicturable, shareItems } from './collectionShare.js';
import * as menu from './collectionTourMenu.js';
import { toast } from './toast.js';

const t = i18n.t;

const NOT_FOUND = 404;

const loadItemChoice = lazily(() => import('./collectionChoice.js'));
const loadRideChoice = lazily(() => import('./chooseRide.js'));
const loadHighlightPicker = lazily(() => import('./highlightPicker.js'));

const saveStatus = createSaveStatus(dom.collectionSaveStatus);

let openPlan;
let selectedId = '';
// What was opened from its row last: closing that leads back to it.
let openedId = '';
// What was asked for since it was added or changed here: the answer has its line and its photos.
let askedFor = '';

const view = () => viewOf(heldCollection(shownId()));
const isLoaded = () => shownId() !== '' && heldCollection(shownId()) !== undefined;
const itemOf = (itemId) => view().items.find(({ id }) => id === itemId);
const change = (operation) => changeCollection(shownId(), operation);

function say(text) {
  dom.collectionStatus.textContent = text;
}

/** Marks a row in the list and its line on the map; '' lets go. */
function selectItem(itemId, mark = markItem) {
  selectedId = itemId;
  mark(itemId);
  selectLine(itemId);
  say(itemId ? describeItem(itemOf(itemId)) : '');
}

/** From below the list, which the rider goes on reading. */
const selectFromBelow = (itemId) => selectItem(itemId, markRow);

async function openItem(itemId) {
  // The enlarged map hides the panel it opens in.
  collapseMap();
  selectItem(itemId);
  openedId = itemId;
  if (itemOf(itemId).tour) {
    selectTour(itemId);
    return;
  }
  await openPlan(itemId);
  // Beside the rail its card, which has taken the map by now.
  if (state.planning) clearItems();
}

function moveItem({ from, to }) {
  const { collection, items } = view();
  const itemIds = items.map(({ id }) => id);
  if (from === to || !itemIds[to]) return;
  const { id: itemId, name } = items[from];
  if (collection.order === 'date') change({ kind: 'sortByHand', itemIds });
  change({ kind: 'moveItem', itemId, beforeId: itemIds.toSpliced(from, 1)[to] ?? '' });
  markItem(selectedId);
  if (menu.isItemMenuOpen(itemId)) menu.renderPlace({ index: to, count: itemIds.length });
  else focusRide(itemId);
  say(t('collection.moved', { name, number: to + 1 }));
}

const moveItemBy = (step) => (itemId) => {
  const from = indexOfItem(itemId);
  moveItem({ from, to: from + step });
};

function removeItem(itemId) {
  const collectionId = shownId();
  const index = indexOfItem(itemId);
  if (itemId === selectedId) selectItem('');
  removeItems({
    collectionId,
    itemIds: [itemId],
    onUndone: () => shownId() === collectionId && focusRide(itemId),
  });
  focusRideAt(index);
}

function openMenu({ itemId, anchor, opener }) {
  const item = itemOf(itemId);
  menu.openItemMenu({
    item,
    place: { index: indexOfItem(itemId), count: view().items.length },
    canShare: isPicturable(item),
    anchor,
    opener,
  });
}

const buttonOf = (itemId, testId) =>
  dom.collectionTourList.querySelector(`[data-testid="${testId}"][data-item-id="${itemId}"]`);

function toggleMenuAt(button) {
  const { itemId, testid } = button.dataset;
  if (menu.isItemMenuOpen(itemId)) {
    menu.closeItemMenu();
    return;
  }
  const opener = () => buttonOf(itemId, testid);
  openMenu({ itemId, anchor: button.getBoundingClientRect(), opener });
}

function pressRow({ target }) {
  const button = target.closest('button');
  if (!button) return;
  const { itemId, testid } = button.dataset;
  // Beside an open card the list leads from one to the next.
  if (openCardId() && testid === 'collection-tour') {
    if (itemId !== openCardId()) openItem(itemId);
  } else if (testid === 'collection-tour' && itemId !== selectedId) {
    selectItem(itemId);
  } else {
    toggleMenuAt(button);
  }
}

const onMap = {
  onSelect: selectItem,
  onMenu: ({ id: itemId, x, y }) =>
    openMenu({
      itemId,
      anchor: { top: y, right: x, bottom: y },
      opener: () => buttonOf(itemId, 'collection-tour'),
    }),
};

// Drawn anew after a tour that was opened, the map no longer knows which row is selected.
const shownOnMap = () => ({ items: view().items, selected: selectedId, ...onMap });

/** A plan that was changed since has another line. */
const isAnswered =
  ({ tours, plans }) =>
  ({ id, plan }) =>
    tours.some((tour) => tour.id === id) ||
    plans.some((one) => one.id === id && one.updatedAt >= plan.updatedAt);

/** What was added or changed here comes with its line and its photos once it is saved. */
async function askForAdded() {
  const collectionId = shownId();
  const held = heldCollection(collectionId);
  const { queue, readAgain } = held;
  const added = view()
    .items.filter((item) => !isAnswered(held)(item))
    .map(({ id, plan }) => id + (plan?.updatedAt ?? ''))
    .join();
  if (added === askedFor || queue.status().state !== 'saved') return;
  askedFor = added;
  if (!added) return;
  await readAgain();
  if (shownId() !== collectionId || !isLoaded()) return;
  render();
  showMap();
}

/** The lines come later than the figures, and there is no replay without them. */
async function showMap() {
  await showItems(shownOnMap());
  if (isLoaded()) renderLookBack({ view: view(), onSelect: selectFromBelow });
}

function render() {
  if (!isLoaded()) return;
  const shown = view();
  const { collection, items } = shown;
  if (selectedId && !items.some(({ id }) => id === selectedId)) selectedId = '';
  renderHead(shown);
  renderCollectionMenu(shown);
  const isEmpty = items.length === 0;
  setVisible(dom.collectionEmpty, isEmpty);
  setVisible(dom.collectionToursTitle, !isEmpty);
  // While there is nothing yet, it is what to do here.
  dom.addItemsButton.className = isEmpty ? 'btn btn-primary btn-full' : 'text-btn';
  showElement(dom.collectionContent);
  renderLookBack({ view: shown, onSelect: selectFromBelow });
  renderHighlights({ collectionId: shownId(), view: shown });
  renderRows({ items, texts: collection.texts, onMove: moveItem });
  menu.closeItemMenuWithout(items.map(({ id }) => id));
  drawItems(shownOnMap());
  if (selectedId) markSelected();
  renderRule(shownId());
  const { queue, mergeKey } = heldCollection(shownId());
  saveStatus.render({ ...queue.status(), mergeKey });
  askForAdded();
}

// Rows drawn anew have lost the mark; the list stays where the rider scrolled it.
function markSelected() {
  if (dom.collectionTourList.querySelector('.selected')?.dataset.itemId === selectedId) return;
  markItem(selectedId);
}

const ofLoaded = [
  dom.collectionContent,
  dom.collectionEmpty,
  dom.collectionHighlights,
  dom.collectionRule,
];

function showLoading({ loading, failed }) {
  setVisible(dom.collectionLoading, loading);
  setVisible(dom.collectionLoadError, failed);
  setVisible(dom.collectionMenu, !loading && !failed);
  if (!loading && !failed) return;
  ofLoaded.forEach(hideElement);
  forgetLookBack();
}

async function load() {
  const collectionId = shownId();
  const known = isLoaded();
  showLoading({ loading: !known, failed: false });
  render();
  const { answer, status } = await holdCollection(collectionId);
  if (shownId() !== collectionId) return;
  if (answer || known) {
    showLoading({ loading: false, failed: false });
    render();
    await showMap();
  } else if (status === NOT_FOUND) {
    toast(t('errors.collectionNotFound'), { type: 'error' });
    dropCollection(collectionId);
  } else {
    showLoading({ loading: false, failed: true });
  }
}

function resetPanel() {
  menu.closeItemMenu();
  forgetLookBack();
  saveStatus.clear();
  clearHead();
  say('');
  forgetFit();
  selectedId = '';
  openedId = '';
  askedFor = '';
}

const frame = createPanelFrame({
  panel: dom.collectionPanel,
  title: dom.collectionTitle,
  onLeave(collectionId) {
    resetPanel();
    heldCollection(collectionId)?.queue.flush();
    clearItems();
  },
  focusRow: focusCard,
});
const { shownId } = frame;

/**
 * Opens it over the list, with one Back step.
 *
 * @param {string} collectionId
 * @param {{ openPlan: (planId: string) => Promise<void> }} planner
 */
export async function openCollectionPanel(collectionId, planner) {
  ({ openPlan } = planner);
  resetPanel();
  // From a link, before or without the list.
  renderName(summaryOf(collectionId)?.name ?? t('nav.collections'));
  frame.show(collectionId);
  await load();
}

async function addItems() {
  const { openItemChoice } = await loadItemChoice();
  openItemChoice({
    collectionId: shownId(),
    onAdded() {
      if (!isLoaded()) return;
      forgetFit();
      showMap();
    },
  });
}

async function chooseHighlights() {
  const { openHighlightPicker } = await loadHighlightPicker();
  openHighlightPicker({ collectionId: shownId() });
}

whenCollectionChanges((collectionId) => {
  if (collectionId !== shownId()) return;
  if (isLoaded()) {
    render();
    return;
  }
  // Gone, and with it what a dialog is about.
  closeAllModals();
  frame.close();
});

function renderBesideCard() {
  if (!shownId()) return;
  if (openCardId()) {
    openedId = openCardId();
    clearItems();
  }
  render();
}
whenAnnounced(TOURS_CHANGED, renderBesideCard);
whenAnnounced(PLANS_CHANGED, renderBesideCard);
whenAnnounced(TOURS_LOADED, () => {
  if (isLoaded()) showMap();
});

/** A card or the planner lay over it and has closed. */
function takeBack() {
  if (!isLoaded() || state.openCollectionId !== shownId() || openCardId()) return;
  // The camera went elsewhere by itself, so that is no place the rider chose.
  forgetFit();
  clearItems();
  render();
  showMap();
  if (dom.collectionPanel.contains(document.activeElement) || currentOpenModal()) return;
  if (!focusRide(openedId)) dom.collectionTitle.focus();
}
whenAnnounced(TOUR_CLOSED, takeBack);
whenAnnounced(PLAN_CLOSED, takeBack);

menu.setupItemMenu({
  onOpen: openItem,
  async onRidden(planId) {
    const collectionId = shownId();
    const { chooseRide } = await loadRideChoice();
    chooseRide({ collectionId, planId });
  },
  onWrite: (itemId) =>
    writeAboutRide({ collection: view().collection, ride: itemOf(itemId), change }),
  onShare: (itemId) => {
    const item = itemOf(itemId);
    shareItems({ items: [item], title: item.name, highlights: view().highlights });
  },
  onEarlier: moveItemBy(-1),
  onLater: moveItemBy(1),
  onRemove: removeItem,
});
setupCollectionMenu({ view, change, close: frame.close });
dom.collectionTourList.addEventListener('click', pressRow);
dom.closeCollectionButton.addEventListener('click', frame.close);
dom.addItemsButton.addEventListener('click', addItems);
dom.chooseHighlightsButton.addEventListener('click', chooseHighlights);
