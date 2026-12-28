// The dialog that puts rides and planned routes into collections, one that exists or a new one.
import { MAX_COLLECTION_ITEMS } from '../lib/collectionItems.js';
import { newCollection } from '../lib/collections.js';
import { holding, idsHeldIn } from '../lib/collectionSummaries.js';
import * as i18n from './i18n.js';
import * as dom from './collectionDom.js';
import { state } from './state.js';
import { createTextSpan, isHidden, setVisible } from './dom.js';
import { closeModal, openModal, wireModalClose } from './modal.js';
import { addCollection } from './collectionCreation.js';
import { removeItems } from './collectionItemRemoval.js';
import {
  changeCollection,
  heldCollection,
  holdCollection,
  whenCollectionChanges,
} from './collectionSaving.js';
import { showSummary, summaryOf } from './collectionSummaries.js';
import { createPicture } from './collectionThumb.js';
import { toast } from './toast.js';

const t = i18n.t;

const NOTHING_ADDED = () => {};
const THUMB_PX = 44;

/** @typedef {{ tourIds: string[], planIds: string[] }} Chosen rides and planned routes */

/** @type {Chosen} */
let chosen = { tourIds: [], planIds: [] };
let onCreated;
let onAdded = NOTHING_ADDED;
let hasAdded = false;
let isCreating = false;
// The new collection as first sent: sent again as it was, it is stored once.
let attempt;

const isOpen = () => !isHidden(dom.collectionPickerModal);

function say(text) {
  dom.collectionPickerStatus.textContent = text;
}

function showProblem(problem) {
  say('');
  dom.collectionPickerError.textContent = problem;
  setVisible(dom.collectionPickerError, problem !== '');
}

const tooMany = () => t('collection.full', { count: MAX_COLLECTION_ITEMS });

function renderTick(checkbox) {
  const held = holding(summaryOf(checkbox.value) ?? { tourIds: [] }, chosen);
  checkbox.checked = held === 'all';
  checkbox.indeterminate = held === 'some';
}

function takeOut(collectionId, taken) {
  const held = idsHeldIn(heldCollection(collectionId).queue.status().document);
  const itemIds = idsHeldIn(taken).filter((id) => held.includes(id));
  removeItems({ collectionId, itemIds, onUndone: renderTicks });
}

/** @returns {string} the problem, if there is one */
const putIn = (collectionId, added) =>
  changeCollection(collectionId, { kind: 'add', ...added }) ? '' : tooMany();

// The dialog may be closed by now, or be about something else.
function reportAddition({ problem, name, isShown }) {
  if (!isShown) {
    if (problem) toast(t('toast.problemWith', { name, problem }), { type: 'error' });
    else toast(t('collection.added', { name }), { type: 'success' });
    return;
  }
  if (problem) {
    showProblem(problem);
    return;
  }
  hasAdded = true;
  say(t('collection.added', { name }));
}

/** A tick counts from the press on, however long the collection takes to be read. */
async function toggle({ checkbox, name }) {
  const { value: collectionId, checked } = checkbox;
  const wanted = chosen;
  const isShown = () => isOpen() && chosen === wanted;
  showProblem('');
  const { problem = '' } = heldCollection(collectionId) ? {} : await holdCollection(collectionId);
  if (!state.user) return;
  if (problem || checked) {
    reportAddition({
      problem: problem || putIn(collectionId, wanted),
      name,
      isShown: isShown(),
    });
  } else {
    takeOut(collectionId, wanted);
  }
  if (isShown()) renderTick(checkbox);
}

function createChoice({ id, name, coverUrl }) {
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.value = id;
  checkbox.addEventListener('change', () => toggle({ checkbox, name }));
  renderTick(checkbox);
  const label = document.createElement('label');
  label.className = 'collection-choice';
  label.dataset.testid = 'collection-choice';
  label.append(
    checkbox,
    createPicture({ id, coverUrl, sizePx: THUMB_PX }),
    createTextSpan('collection-choice-name', name),
  );
  const item = document.createElement('li');
  item.append(label);
  return item;
}

const renderTicks = () =>
  dom.collectionPickerList.querySelectorAll('input').forEach((checkbox) => renderTick(checkbox));

const isSameChoice = (one, other) => {
  const [ids, others] = [idsHeldIn(one), idsHeldIn(other)];
  return ids.length === others.length && ids.every((id) => others.includes(id));
};

async function create(name) {
  if (!attempt || !isSameChoice(attempt, chosen)) {
    attempt = newCollection({ id: crypto.randomUUID(), name, ...chosen });
  }
  const sent = attempt;
  const { answer, status, problem } = await addCollection(sent);
  if (!answer) {
    // Refused, it is not stored; without an answer it may be.
    if (status < 500) attempt = undefined;
    return { problem };
  }
  attempt = undefined;
  const { id, kind } = sent;
  if (!state.user) return {};
  showSummary({
    id,
    kind,
    name: sent.name,
    tourCount: sent.tourIds.length,
    tourIds: sent.tourIds,
    planIds: sent.planIds,
    updatedAt: answer.updatedAt,
  });
  if (name !== sent.name && (await holdCollection(id)).answer) {
    changeCollection(id, { kind: 'rename', name });
  }
  return { id };
}

function showCreated({ id, name }) {
  dom.newCollectionNameInput.value = '';
  if (onCreated) {
    const open = onCreated;
    onAdded = NOTHING_ADDED;
    closeCollectionPicker();
    open(id);
    return;
  }
  hasAdded = true;
  dom.collectionPickerList.prepend(createChoice(summaryOf(id)));
  dom.collectionPickerList.parentElement.scrollTop = 0;
  say(t('collection.created', { name }));
}

async function submitNew(event) {
  event.preventDefault();
  const name = dom.newCollectionNameInput.value.trim();
  if (isCreating || !name) return;
  if (idsHeldIn(chosen).length > MAX_COLLECTION_ITEMS) {
    showProblem(tooMany());
    return;
  }
  showProblem('');
  // Ignored rather than `disabled`, which would take the focus off the button.
  isCreating = true;
  dom.createCollectionButton.setAttribute('aria-disabled', 'true');
  const { id, problem } = await create(name);
  isCreating = false;
  dom.createCollectionButton.setAttribute('aria-disabled', 'false');
  // Closed meanwhile, the new one is in the list.
  if (!isOpen()) {
    if (problem && state.user) toast(t('toast.problemWith', { name, problem }), { type: 'error' });
    return;
  }
  if (id) showCreated({ id, name });
  else if (problem) showProblem(problem);
}

function closeCollectionPicker() {
  closeModal(dom.collectionPickerModal);
  if (hasAdded) onAdded();
  hasAdded = false;
}

/** One by its name, several as a number. */
function chosenText() {
  const { tourIds, planIds } = chosen;
  const [name = ''] = [
    ...state.tours.filter(({ id }) => tourIds.includes(id)),
    ...state.plans.filter(({ id }) => planIds.includes(id)),
  ].map((one) => one.name);
  const count = idsHeldIn(chosen).length;
  return count === 1 ? name : t('collection.tourCount', { count });
}

function describe() {
  const isNew = idsHeldIn(chosen).length === 0;
  dom.collectionPickerTitle.textContent = t(isNew ? 'collection.new' : 'collection.addTours');
  dom.newCollectionLabel.textContent = t(isNew ? 'edit.name' : 'collection.new');
  setVisible(dom.collectionPickerCount, !isNew);
  setVisible(dom.collectionPickerList, !isNew);
  dom.collectionPickerCount.textContent = chosenText();
}

/**
 * A tick says that all that is chosen is in a collection, a dash that some of it is. Each change saves
 * by itself.
 *
 * @param {{ tourIds?: string[], planIds?: string[], onCreated?: (collectionId: string) => void, onAdded?: () => void }}
 *   choice without anything chosen only the form for a new collection. `onCreated` takes over from the dialog,
 *   which else stays; `onAdded` hears that it closed after something was added
 */
export function openCollectionPicker(choice) {
  const { tourIds = [], planIds = [] } = choice;
  chosen = { tourIds, planIds };
  ({ onCreated, onAdded = NOTHING_ADDED } = choice);
  hasAdded = false;
  const isForAny = idsHeldIn(chosen).length > 0;
  const isListMissing = isForAny && state.collectionsLoadFailed;
  showProblem(isListMissing ? t('collections.loadError') : '');
  describe();
  // As they are now: a list that sorted itself anew would move the next line from under the finger.
  const offered = state.collections.filter(({ archived }) => !archived);
  const choices = isForAny ? offered.map(createChoice) : [];
  dom.collectionPickerList.replaceChildren(...choices);
  openModal(dom.collectionPickerModal, closeCollectionPicker);
}

whenCollectionChanges((collectionId) => {
  if (!isOpen()) return;
  const saving = heldCollection(collectionId)?.queue.status().state;
  const saysNotSaved = dom.collectionPickerStatus.textContent === t('collection.notSaved');
  if (saving === 'retrying') say(t('collection.notSaved'));
  if (saving === 'saved' && saysNotSaved) say(t('collection.saved'));
});
// Before app.js, whose Escape knows nothing of what follows an addition.
dom.collectionPickerModal.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  event.preventDefault();
  closeCollectionPicker();
});
dom.newCollectionForm.addEventListener('submit', submitNew);
wireModalClose({
  modal: dom.collectionPickerModal,
  closeButton: dom.closeCollectionPickerButton,
  onClose: closeCollectionPicker,
});
