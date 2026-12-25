// The dialog that puts tours into collections, one that exists or a new one.
import { MAX_COLLECTION_TOURS, newCollection } from '../lib/collections.js';
import { collectionKey, holding } from '../lib/collectionSummaries.js';
import { undoRemoval } from '../lib/collectionUndo.js';
import * as i18n from './i18n.js';
import * as dom from './collectionDom.js';
import { state } from './state.js';
import { createTextSpan, isHidden, setVisible } from './dom.js';
import { closeModal, openModal, wireModalClose } from './modal.js';
import { commitPending, pendingKeys, scheduleUndoable } from './undoableAction.js';
import { createCollection } from './collectionRequests.js';
import {
  changeCollection,
  heldCollection,
  holdCollection,
  whenCollectionChanges,
} from './collectionSaving.js';
import { showSummary, summaryOf } from './collectionSummaries.js';
import { createThumb } from './collectionThumb.js';
import { toast } from './toast.js';

const t = i18n.t;

const CONFLICT = 409;
const NOTHING_ADDED = () => {};

let tourIds = [];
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

const tooMany = () => t('collection.full', { count: MAX_COLLECTION_TOURS });

function renderTick(checkbox) {
  const held = holding(summaryOf(checkbox.value) ?? { tourIds: [] }, tourIds);
  checkbox.checked = held === 'all';
  checkbox.indeterminate = held === 'some';
}

function removeTours(collectionId, chosenIds) {
  const { document: before } = heldCollection(collectionId).queue.status();
  const removed = chosenIds.filter((tourId) => before.tourIds.includes(tourId));
  changeCollection(collectionId, { kind: 'removeRides', tourIds: removed });
  scheduleUndoable({
    message: t('collection.removed', { name: before.name }),
    commit: () => {},
    revert: () => {
      undoRemoval(before, removed).forEach((operation) =>
        changeCollection(collectionId, operation),
      );
      renderTicks();
    },
  });
}

/** @returns {string} the problem, if there is one */
function addTours(collectionId, chosenIds) {
  const isAdded = changeCollection(collectionId, { kind: 'addRides', tourIds: chosenIds });
  return isAdded ? '' : tooMany();
}

// The dialog may be closed by now, or be about other tours.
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
  const chosenIds = tourIds;
  const isShown = () => isOpen() && tourIds === chosenIds;
  showProblem('');
  const { problem = '' } = heldCollection(collectionId) ? {} : await holdCollection(collectionId);
  if (!state.user) return;
  if (problem || checked) {
    reportAddition({
      problem: problem || addTours(collectionId, chosenIds),
      name,
      isShown: isShown(),
    });
  } else {
    removeTours(collectionId, chosenIds);
  }
  if (isShown()) renderTick(checkbox);
}

function createChoice({ id, name, coverUrl, tourIds: held }) {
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
    createThumb({ coverUrl, tourCount: held.length }),
    createTextSpan('collection-row-name', name),
  );
  const item = document.createElement('li');
  item.append(label);
  return item;
}

const renderTicks = () =>
  dom.collectionPickerList.querySelectorAll('input').forEach((checkbox) => renderTick(checkbox));

// The API counts a deleted one until its Undo window ends, so at the limit that ends now.
async function send(collection) {
  const outcome = await createCollection(collection);
  const removals = [...pendingKeys()].filter((key) => key.startsWith(collectionKey('')));
  if (outcome.status !== CONFLICT || removals.length === 0) return outcome;
  await commitPending(removals);
  return createCollection(collection);
}

const isSameChoice = (one, other) =>
  one.length === other.length && one.every((id) => other.includes(id));

async function create(name) {
  if (!attempt || !isSameChoice(attempt.tourIds, tourIds)) {
    attempt = newCollection({ id: crypto.randomUUID(), name, tourIds });
  }
  const sent = attempt;
  const { answer, status, problem } = await send(sent);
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
  dom.collectionPickerList.scrollTop = 0;
  say(t('collection.created', { name }));
}

async function submitNew(event) {
  event.preventDefault();
  const name = dom.newCollectionNameInput.value.trim();
  if (isCreating || !name) return;
  if (tourIds.length > MAX_COLLECTION_TOURS) {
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
  if (!isOpen()) return;
  if (id) showCreated({ id, name });
  else if (problem) showProblem(problem);
}

function closeCollectionPicker() {
  closeModal(dom.collectionPickerModal);
  if (hasAdded) onAdded();
  hasAdded = false;
}

function describe() {
  const isNew = tourIds.length === 0;
  dom.collectionPickerTitle.textContent = t(isNew ? 'collection.new' : 'collection.addTours');
  dom.newCollectionLabel.textContent = t(isNew ? 'edit.name' : 'collection.new');
  setVisible(dom.collectionPickerCount, !isNew);
  setVisible(dom.collectionPickerList, !isNew);
  const [tour] = state.tours.filter(({ id }) => id === tourIds[0]);
  dom.collectionPickerCount.textContent =
    tourIds.length === 1
      ? (tour?.name ?? '')
      : t('collection.tourCount', { count: tourIds.length });
}

/**
 * A tick says that all these tours are in a collection, a dash that some are. Each change saves by
 * itself.
 *
 * @param {{ tourIds: string[], onCreated?: (collectionId: string) => void, onAdded?: () => void }}
 *   choice without a tour only the form for a new collection. `onCreated` takes over from the dialog,
 *   which else stays; `onAdded` hears that it closed after something was added
 */
export function openCollectionPicker(choice) {
  ({ tourIds, onCreated, onAdded = NOTHING_ADDED } = choice);
  hasAdded = false;
  const isListMissing = tourIds.length > 0 && state.collectionsLoadFailed;
  showProblem(isListMissing ? t('collection.loadListError') : '');
  describe();
  // As they are now: a list that sorted itself anew would move the next line from under the finger.
  const choices = tourIds.length > 0 ? state.collections.map(createChoice) : [];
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
