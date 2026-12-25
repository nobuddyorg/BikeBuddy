// The collections this page has read in full, each with the queue that saves it.
import { applyOperations, collectionBody, collectionRides } from '../lib/collections.js';
import { collectionKey } from '../lib/collectionSummaries.js';
import { highlightsOf, photoKey, picturesByPhoto, toursOnScreen } from '../lib/collectionView.js';
import { createSaveQueue } from '../lib/saveQueue.js';
import { tourKey } from '../lib/tours.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import { TOURS_LOADED, whenAnnounced } from './events.js';
import { confirmDialog } from './confirm.js';
import { toast } from './toast.js';
import { pendingKeys } from './undoableAction.js';
import { fetchCollection, saveCollection } from './collectionRequests.js';
import { keepChanges, keptChanges } from './collectionKept.js';
import { removeSummary, showSummary } from './collectionSummaries.js';

const t = i18n.t;

const SIGN_OUT_SAVE_WAIT_MS = 5000;

// By the id of the collection: { id, queue, tours, unlistedIds, highlights, pictures, updatedAt,
// mergeKey }, where mergeKey names the notice after another device changed it too.
const held = new Map();
// Each asked for only once at a time, by id.
const reading = new Map();
const listeners = [];
const reportChange = (collectionId) => listeners.forEach((listener) => listener(collectionId));

/** @param {(collectionId: string) => void} listener hears each change of a collection and of its saving */
export const whenCollectionChanges = (listener) => listeners.push(listener);

export const heldCollection = (collectionId) => held.get(collectionId);

const isUnsaved = ({ queue }) => queue.status().state !== 'saved';
const isBeingDeleted = (collectionId) => pendingKeys().has(collectionKey(collectionId));

// A tour in its Undo window is gone for the rider, though the API still answers it.
function unlistedIds(tours) {
  const pending = pendingKeys();
  return tours
    .map(({ id }) => id)
    .filter((id) => !pending.has(tourKey(id)) && !state.tours.some((tour) => tour.id === id));
}

const answeredParts = ({ collection, tours, highlights }) => ({
  tours,
  unlistedIds: unlistedIds(tours),
  highlights,
  updatedAt: collection.updatedAt,
  pictures: picturesByPhoto(
    [highlights.chosen, highlights.suggested, highlights.cover ?? []].flat(),
  ),
});

function publish(entry) {
  const { id, queue, pictures, updatedAt } = entry;
  if (!isBeingDeleted(id)) {
    const { kind, name, tourIds, cover } = queue.status().document;
    const coverUrl = cover && pictures.get(photoKey(cover))?.thumbUrl;
    const tourCount = tourIds.length;
    showSummary({ id, kind, name, tourCount, tourIds, updatedAt, ...(coverUrl && { coverUrl }) });
  }
  reportChange(id);
}

// Its panel says it as well, but may have been closed by now.
function reportProblem({ id, queue }) {
  const { state: saving, problem, document } = queue.status();
  if (!['refused', 'gone'].includes(saving) || isBeingDeleted(id)) return;
  if (saving === 'refused' && id === state.openCollectionId) return;
  toast(t('toast.problemWith', { name: document.name, problem }), { type: 'error' });
}

function createEntry(answer) {
  const { id } = answer.collection;
  const entry = { id, mergeKey: '', ...answeredParts(answer) };
  entry.queue = createSaveQueue({
    document: answer.collection,
    send: async ({ saveId, revision, document }) => {
      const outcome = await saveCollection(id, {
        saveId,
        revision,
        collection: collectionBody(document),
      });
      if (outcome.answer) entry.updatedAt = outcome.answer.updatedAt;
      return outcome;
    },
    reload: async () => {
      const outcome = await fetchCollection(id);
      if (!outcome.answer) return outcome;
      Object.assign(entry, answeredParts(outcome.answer));
      return { answer: outcome.answer.collection };
    },
    applyOperations,
    schedule: (callback, delayMs) => {
      const timer = setTimeout(callback, delayMs);
      return () => clearTimeout(timer);
    },
    newSaveId: () => crypto.randomUUID(),
    keep: (unsaved) => keepChanges(id, unsaved),
    onChange: () => {
      reportProblem(entry);
      if (entry.queue.status().state === 'gone') dropCollection(id);
      else publish(entry);
    },
    onMerge: ({ skipped }) => {
      entry.mergeKey = skipped.length > 0 ? 'collection.partlyMerged' : 'collection.alsoChanged';
    },
  });
  return entry;
}

/** Takes a collection that no longer exists off every screen, with what was not saved of it. */
export function dropCollection(collectionId) {
  held.get(collectionId)?.queue.stop();
  held.delete(collectionId);
  keepChanges(collectionId, null);
  removeSummary(collectionId);
  reportChange(collectionId);
}

const documentOf = (entry) => entry?.queue.status().document;

async function read(collectionId) {
  const documentBefore = documentOf(held.get(collectionId));
  const outcome = await fetchCollection(collectionId);
  // Changed while it was read, saved or not: what is held knows more. Or the session has ended.
  const before = held.get(collectionId);
  if (before && (isUnsaved(before) || documentOf(before) !== documentBefore)) {
    if (outcome.answer) Object.assign(before, answeredParts(outcome.answer));
    return { answer: before };
  }
  if (!outcome.answer || !state.user) return outcome;
  before?.queue.stop();
  const entry = createEntry(outcome.answer);
  held.set(collectionId, entry);
  publish(entry);
  const unsaved = keptChanges(collectionId);
  if (unsaved) entry.queue.resume(unsaved);
  return { answer: entry };
}

/**
 * Reads a collection in full, unless changes to it still wait for their save, and takes up what a page
 * that went away had not saved.
 *
 * @param {string} collectionId
 * @returns {Promise<import('../lib/saveQueue.js').Outcome>} never a rejection
 */
export function holdCollection(collectionId) {
  if (!reading.has(collectionId)) {
    reading.set(
      collectionId,
      read(collectionId).finally(() => reading.delete(collectionId)),
    );
  }
  return reading.get(collectionId);
}

/** @param {string} collectionId @param {import('../lib/collections.js').Operation} operation */
export function changeCollection(collectionId, operation) {
  const entry = held.get(collectionId);
  if (!entry) return false;
  entry.mergeKey = '';
  return entry.queue.change(operation);
}

/** Links of photos that the collection's answer did not hold. */
export function learnPictures(entry, pictures) {
  entry.pictures = picturesByPhoto([...entry.pictures.values(), ...pictures]);
}

/** What the screens show of a collection, with every change, saved or not. */
export function viewOf(entry) {
  const { document: collection } = entry.queue.status();
  const known = toursOnScreen({
    answered: entry.tours,
    listed: state.tours,
    unlistedIds: entry.unlistedIds,
  });
  const rides = collectionRides({ collection, tours: known });
  const tours = rides.map(({ tour }) => tour);
  const { highlights: answered, pictures } = entry;
  return {
    collection,
    rides,
    tours,
    highlights: highlightsOf({ answered, collection, tours, pictures }),
  };
}

const entriesToSave = () =>
  [...held.values()].filter((entry) => isUnsaved(entry) && !isBeingDeleted(entry.id));

/** Asked before a sign-out. @returns {Promise<boolean>} whether nothing is lost, or the rider agrees */
export async function mayDropChanges() {
  if (entriesToSave().length === 0) return true;
  const waitedLongEnough = new Promise((resolve) => setTimeout(resolve, SIGN_OUT_SAVE_WAIT_MS));
  await Promise.race([
    Promise.all(entriesToSave().map(({ queue }) => queue.flush())),
    waitedLongEnough,
  ]);
  const names = entriesToSave().map(({ queue }) => queue.status().document.name);
  if (names.length === 0) return true;
  return confirmDialog({
    title: t('collection.unsavedTitle'),
    message: t('planner.discardMessage', { name: names.join(', ') }),
    confirmLabel: t('nav.signOut'),
  });
}

/** For good, as the session is over; what is kept in this tab stays. */
export function stopSaving() {
  held.forEach(({ queue }) => queue.stop());
  held.clear();
}

// Opened from a link before the list was there, every tour counted as unlisted.
whenAnnounced(TOURS_LOADED, () => {
  held.forEach((entry) => {
    entry.unlistedIds = unlistedIds(entry.tours);
  });
});
// A page that goes away may never come back to its timer.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'hidden') return;
  entriesToSave()
    .filter(({ queue }) => queue.status().state === 'open')
    .forEach(({ queue }) => queue.flush());
});
