// The packing list of the open trip, in groups, with ticks that also work without a network.
import { groupNamed, groupsOf, starterList, takenOver } from '../lib/packingList.js';
import {
  addListItems,
  changeListItem,
  removeListItems,
  renameListGroup,
  tickListItem,
  untickListItem,
} from '../lib/tripChanges.js';
import { collectionWords } from '../lib/collectionWords.js';
import * as i18n from './i18n.js';
import * as dom from './helperDom.js';
import { fetchCollection } from './collectionRequests.js';
import { onceAtATime } from './dialogTalk.js';
import { createTextSpan, isHidden, setVisible } from './dom.js';
import { showItems } from './keyedList.js';
import {
  createEditButton,
  createLine,
  createLineDialog,
  createLineForm,
  isFilled,
} from './lineDialog.js';
import { state } from './state.js';
import { newId } from './tripMaking.js';
import { applyWithUndo } from './tripNotice.js';
import { trip } from './tripStore.js';
import { applyChange } from './tripTalk.js';

const t = i18n.t;

const list = () => trip().list ?? [];
const itemOf = (itemId) => list().find(({ id }) => id === itemId);
const groupTitle = (name) => name || t('list.other');
const listChanged = () => ({ label: t('trip.did.list') });

let itemForm;
let groupForm;
/** What the fields were filled from: another device may have changed the item since. */
let itemShown;
/** Trips whose list turned out to be empty. */
let withoutList = new Set();

function editItem(itemId) {
  itemShown = itemOf(itemId);
  const { text, group } = itemShown;
  dom.listEditLabel.textContent = t('list.edit', { name: text });
  dom.removeListItemButton.textContent = t('list.remove', { name: text });
  dom.listEditText.value = text;
  dom.listEditGroup.value = group;
  groupForm.reset();
  itemForm.unfold(itemId);
}

function saveItem(event) {
  event.preventDefault();
  if (!isFilled(dom.listEditForm)) return;
  const itemId = itemForm.place();
  const others = list().filter(({ id }) => id !== itemId);
  const typed = {
    text: dom.listEditText.value,
    group: groupNamed(others, dom.listEditGroup.value),
  };
  const edits = Object.entries(typed).filter(([field, value]) => value !== itemShown[field]);
  if (edits.length > 0) {
    const changes = Object.fromEntries(edits);
    applyChange(changeListItem(trip(), { itemId, changes }), listChanged());
  }
  itemForm.fold();
}

function removeItem() {
  const itemId = itemForm.place();
  applyWithUndo(removeListItems(trip(), { itemIds: [itemId] }), listChanged());
  itemForm.fold();
}

function editGroup(name) {
  dom.listRenameLabel.textContent = t('list.renameGroup', { name });
  dom.listRenameName.value = name;
  itemForm.reset();
  groupForm.unfold(name);
}

function saveGroup(event) {
  event.preventDefault();
  if (!isFilled(dom.listRenameForm)) return;
  const group = groupForm.place();
  const others = list().filter((item) => item.group !== group);
  const name = groupNamed(others, dom.listRenameName.value);
  if (name !== group) applyChange(renameListGroup(trip(), { group, name }), listChanged());
  groupForm.fold(name);
}

function tick(itemId, isDone) {
  const { text: place } = itemOf(itemId);
  const operation = isDone ? tickListItem : untickListItem;
  applyChange(operation(trip(), { itemId }), {
    label: t(isDone ? 'trip.did.ticked' : 'trip.did.unticked', { place }),
  });
}

function createItem({ id, text }) {
  const label = document.createElement('label');
  label.className = 'list-tick';
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.addEventListener('change', () => tick(id, box.checked));
  label.append(box, createTextSpan('line-name', text));
  const edit = { key: id, label: t('list.edit', { name: text }), onClick: () => editItem(id) };
  return createLine({ testid: 'list-item', content: label, edit });
}

const itemRow = ({ id, text, done = false }) => ({
  key: id,
  look: text,
  create: () => createItem({ id, text }),
  update(row) {
    row.querySelector('[type="checkbox"]').checked = done;
    row.classList.toggle('is-done', done);
    itemForm.placeIn(row, id);
  },
});

function createGroup(name) {
  const section = document.createElement('section');
  section.className = 'list-group';
  section.dataset.testid = 'list-group';
  const head = document.createElement('div');
  head.className = 'list-group-head';
  const title = document.createElement('h3');
  title.className = 'section-title';
  title.textContent = groupTitle(name);
  const shown = document.createElement('div');
  shown.className = 'line-shown';
  shown.append(title);
  if (name) {
    const label = t('list.renameGroup', { name });
    shown.append(createEditButton({ key: name, label, onClick: () => editGroup(name) }));
  }
  head.append(shown);
  const rows = document.createElement('ul');
  rows.className = 'line-rows';
  rows.setAttribute('aria-label', groupTitle(name));
  section.append(head, rows);
  return section;
}

function renderGroups() {
  const groups = groupsOf(list());
  const sections = groups.map(({ name, items }) => ({
    key: name,
    look: name,
    create: () => createGroup(name),
    update(section) {
      const [head, rows] = section.children;
      // Without any group, a heading says nothing.
      setVisible(head, name !== '' || groups.length > 1);
      groupForm.placeIn(head, name || undefined);
      showItems(rows, items.map(itemRow));
    },
  }));
  showItems(dom.listGroups, sections);
  dom.listGroupNames.replaceChildren(
    ...groups.flatMap(({ name }) => (name ? [new Option('', name)] : [])),
  );
}

function render() {
  const all = list().length;
  const done = list().filter((item) => item.done).length;
  dom.listProgress.textContent = all > 0 ? t('list.packed', { done, all }) : '';
  setVisible(dom.listEmpty, all === 0);
  setVisible(dom.startListButton, all === 0);
  renderGroups();
  setVisible(dom.listTakeOver, otherTrips().length > 0);
}

function addItem(event) {
  event.preventDefault();
  if (!isFilled(dom.listAddForm)) return;
  const group = groupNamed(list(), dom.listAddGroup.value);
  const item = { id: newId(), text: dom.listAddText.value, group };
  if (!applyChange(addListItems(trip(), { items: [item] }), listChanged())) return;
  dom.listAddText.value = '';
  // The next one most likely belongs to the same group.
  dom.listAddText.focus();
  dom.listAddForm.scrollIntoView({ block: 'nearest' });
}

function start() {
  const items = starterList({ translate: t, newId });
  if (applyWithUndo(addListItems(trip(), { items }), listChanged())) dom.listAddText.focus();
}

const whenOf = ({ startDate, updatedAt }) => startDate ?? updatedAt;

/** The latest first: most likely its list is the one to take. */
function otherTrips() {
  return state.trips
    .filter(({ id }) => id !== state.openCollectionId)
    .toSorted((one, other) => whenOf(other).localeCompare(whenOf(one)));
}

function showSources(isShown) {
  dom.takeOverListButton.setAttribute('aria-expanded', String(isShown));
  setVisible(dom.listSources, isShown);
  if (!isShown) return;
  const trips = otherTrips();
  const areAllEmpty = trips.every(({ id }) => withoutList.has(id));
  dom.listSourcesHint.textContent = t(areAllEmpty ? 'list.takeOverNone' : 'list.takeOverHint');
  showItems(dom.listSourceChoices, areAllEmpty ? [] : trips.map(sourceRow));
}

async function takeFrom(source) {
  dom.listMessage.textContent = '';
  const target = state.openCollectionId;
  const { answer, problem } = await fetchCollection(source.id);
  if (isHidden(dom.listModal) || state.openCollectionId !== target || !trip()) return;
  if (!answer) {
    dom.listMessage.textContent = problem;
    return;
  }
  const { list: from = [] } = answer.collection;
  if (from.length === 0) {
    withoutList.add(source.id);
    dom.listMessage.textContent = `${source.name}: ${t('list.empty')}`;
    showSources(true);
    return;
  }
  const items = takenOver(list(), { from, newId });
  if (items.length > 0 && !applyWithUndo(addListItems(trip(), { items }), listChanged())) return;
  dom.listMessage.textContent = t('list.takenOver', { count: items.length });
  dom.takeOverListButton.focus();
  showSources(false);
}

function createSource(source, meta) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-secondary trip-choice';
  button.dataset.testid = 'list-source';
  button.append(
    createTextSpan('trip-choice-label', source.name),
    ' ',
    createTextSpan('trip-choice-meta', meta),
  );
  const take = onceAtATime(button, takeFrom);
  button.addEventListener('click', () => take(source));
  const item = document.createElement('li');
  item.append(button);
  return item;
}

function sourceRow(source) {
  const { id, name, startDate, dayCount } = source;
  const words = collectionWords({ t, locale: i18n.intlLocale() });
  const about = words.dates({ startDate, dayCount }) || t('collection.days', { count: dayCount });
  const meta = withoutList.has(id) ? t('list.empty') : about;
  return { key: id, look: [name, meta], create: () => createSource(source, meta) };
}

function forget() {
  itemForm.reset();
  groupForm.reset();
  dom.listGroups.replaceChildren();
  dom.listSourceChoices.replaceChildren();
  dom.listAddForm.reset();
  withoutList = new Set();
}

let open = () => {};

/** Of the open trip. */
export function openTripList() {
  dom.listMessage.textContent = '';
  showSources(false);
  open();
}

export function setup() {
  const inPlace = { holder: dom.listForms, elsewhere: dom.listAddText, render };
  itemForm = createLineForm({
    ...inPlace,
    form: dom.listEditForm,
    cancelButton: dom.cancelListItemButton,
  });
  groupForm = createLineForm({
    ...inPlace,
    form: dom.listRenameForm,
    cancelButton: dom.cancelListGroupButton,
  });
  open = createLineDialog({
    modal: dom.listModal,
    closeButton: dom.closeListButton,
    render,
    forget,
  });
  dom.listAddForm.addEventListener('submit', addItem);
  dom.listEditForm.addEventListener('submit', saveItem);
  dom.removeListItemButton.addEventListener('click', removeItem);
  dom.listRenameForm.addEventListener('submit', saveGroup);
  dom.startListButton.addEventListener('click', start);
  dom.takeOverListButton.addEventListener('click', () => showSources(isHidden(dom.listSources)));
}
