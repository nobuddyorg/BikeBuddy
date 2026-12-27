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
  createLineButton,
  createLineDialog,
  createLineForm,
  isFilled,
  NEW_LINE,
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
/** The key of what adds to a group, beside that of what renames it. */
const addingTo = (name) => `+${name}`;

let itemForm;
let groupForm;
let addForm;
/** What the fields were filled from: another device may have changed the item since. */
let itemShown;
/** Trips whose list turned out to be empty. */
let withoutList = new Set();

/** One form at a time. */
function unfold(form, key) {
  for (const other of [itemForm, groupForm, addForm]) if (other !== form) other.reset();
  form.unfold(key);
}

/** Saves what is typed in the form that is open. */
const leaveForms = () => [itemForm, groupForm, addForm].every((form) => form.leave());
/** The last item of a group may just have moved to another one. */
const hasGroup = (name) => groupsOf(list()).some((group) => group.name === name);

function editItem(itemId) {
  if (!leaveForms()) return;
  itemShown = itemOf(itemId);
  const { text, group } = itemShown;
  dom.listEditLabel.textContent = t('list.edit', { name: text });
  dom.removeListItemButton.textContent = t('list.remove', { name: text });
  dom.listEditText.value = text;
  dom.listEditGroup.value = group;
  unfold(itemForm, itemId);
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
  if (!leaveForms() || !hasGroup(name)) return;
  dom.listRenameLabel.textContent = t('list.renameGroup', { name });
  dom.listRenameName.value = name;
  unfold(groupForm, name);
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
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.setAttribute('aria-label', text);
  box.addEventListener('change', () => tick(id, box.checked));
  const label = document.createElement('label');
  label.className = 'list-tick';
  label.append(box);
  const word = createLineButton({
    ...{ key: id, label: t('list.edit', { name: text }) },
    onClick: () => editItem(id),
  });
  word.append(createTextSpan('line-name', text));
  return createLine({ testid: 'list-item', content: [label, word] });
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
  const title = document.createElement('h3');
  title.className = 'section-title';
  title.textContent = groupTitle(name);
  const shown = document.createElement('div');
  shown.className = 'section-head';
  shown.append(title);
  if (name) {
    const label = t('list.renameGroup', { name });
    shown.append(createEditButton({ key: name, label, onClick: () => editGroup(name) }));
  }
  const add = createEditButton({
    ...{ key: addingTo(name), icon: 'plus', label: t('list.addTo', { name: groupTitle(name) }) },
    onClick: () => toggleAdding(addingTo(name)),
  });
  add.setAttribute('aria-expanded', 'false');
  shown.append(add);
  head.append(shown);
  const rows = document.createElement('ul');
  rows.className = 'line-rows';
  rows.setAttribute('aria-label', groupTitle(name));
  section.append(head, rows, document.createElement('div'));
  return section;
}

function renderGroups() {
  const groups = groupsOf(list());
  const sections = groups.map(({ name, items }) => ({
    key: name,
    look: name,
    create: () => createGroup(name),
    update(section) {
      const [head, rows, foot] = section.children;
      groupForm.placeIn(head, name || undefined);
      showItems(rows, items.map(itemRow));
      addForm.placeIn(foot, addingTo(name));
      const add = head.querySelector('[aria-expanded]');
      add.setAttribute('aria-expanded', String(addForm.place() === addingTo(name)));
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
  addForm.placeIn(dom.listNewGroup, NEW_LINE);
  dom.newListGroupButton.setAttribute('aria-expanded', String(addForm.place() === NEW_LINE));
  setVisible(dom.listTakeOver, all === 0 && otherTrips().length > 0);
}

function toggleAdding(key) {
  if (addForm.place() === key) addForm.fold();
  else if (leaveForms() && (key === NEW_LINE || hasGroup(key.slice(1)))) startAdding(key);
}

/** To a group, or with NEW_LINE to one that is not there yet. */
function startAdding(key) {
  const isNewGroup = key === NEW_LINE;
  dom.listAddForm.reset();
  setVisible(dom.listAddGroupField, isNewGroup);
  dom.listAddGroup.required = isNewGroup;
  unfold(addForm, key);
}

function addItem(event) {
  event.preventDefault();
  if (!isFilled(dom.listAddForm)) return;
  const place = addForm.place();
  const isNewGroup = place === NEW_LINE;
  const group = isNewGroup ? groupNamed(list(), dom.listAddGroup.value) : place.slice(1);
  const item = { id: newId(), text: dom.listAddText.value, group };
  if (!applyChange(addListItems(trip(), { items: [item] }), listChanged())) return;
  dom.listAddText.value = '';
  // The next one most likely belongs to the same group.
  if (isNewGroup) startAdding(addingTo(group));
  dom.listAddText.focus();
  dom.listAddForm.scrollIntoView({ block: 'nearest' });
}

const focusFirstTick = () => dom.listGroups.querySelector('[type="checkbox"]').focus();

function start() {
  const items = starterList({ translate: t, newId });
  if (applyWithUndo(addListItems(trip(), { items }), listChanged())) focusFirstTick();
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
  showSources(false);
  focusFirstTick();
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
  addForm.reset();
  dom.listGroups.replaceChildren();
  dom.listSourceChoices.replaceChildren();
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
  const inPlace = { holder: dom.listForms, elsewhere: dom.newListGroupButton, render };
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
  addForm = createLineForm({ ...inPlace, form: dom.listAddForm });
  open = createLineDialog({
    modal: dom.listModal,
    closeButton: dom.closeListButton,
    render,
    forget,
  });
  dom.newListGroupButton.addEventListener('click', () => toggleAdding(NEW_LINE));
  dom.listAddForm.addEventListener('submit', addItem);
  dom.listEditForm.addEventListener('submit', saveItem);
  dom.removeListItemButton.addEventListener('click', removeItem);
  dom.listRenameForm.addEventListener('submit', saveGroup);
  dom.startListButton.addEventListener('click', start);
  dom.takeOverListButton.addEventListener('click', () => showSources(isHidden(dom.listSources)));
}
