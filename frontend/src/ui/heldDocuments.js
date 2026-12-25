// The collections and trips this page has read in full, each with the queue that saves it.
import { collectionKey } from '../lib/collectionSummaries.js';
import { createSaveQueue } from '../lib/saveQueue.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import { confirmDialog } from './confirm.js';
import { toast } from './toast.js';
import { pendingKeys } from './undoableAction.js';
import { fetchCollection, saveCollection } from './collectionRequests.js';

const t = i18n.t;

const SIGN_OUT_SAVE_WAIT_MS = 5000;

/**
 * @typedef {{ id: string, queue: ReturnType<typeof createSaveQueue>, updatedAt: string, mergeKey: string }
 *   & Record<string, any>} Entry `mergeKey` names the notice after another device changed it too
 */
/**
 * @typedef {{
 *   kept: { get: (id: string) => object, keep: (id: string, unsaved: object | null) => void },
 *   bodyOf: (document: object) => object,
 *   applyOperations: Function,
 *   partsOf: (answer: object) => object,
 *   learn: (entry: Entry, exchange: { document: object, answer: object }) => void,
 *   publish: (entry: Entry) => void,
 *   dropped: (id: string) => void,
 *   isCurrent: (entry: Entry, answer: object) => boolean,
 * }} Kind what is particular to collections or to trips: `partsOf` what an entry holds beside its
 *   document, anew with each answer; `learn` what a save or a reading answered; `publish` and
 *   `dropped` tell the screens; `isCurrent` whether what is held stays when it is read again
 */

/** @type {Map<string, Entry>} by id, of either kind */
const held = new Map();
// Each asked for only once at a time, by id.
const reading = new Map();

const isUnsaved = ({ queue }) => queue.status().state !== 'saved';
const documentOf = (entry) => entry?.queue.status().document;

/** @param {string} id of a collection or a trip */
export const isBeingDeleted = (id) => pendingKeys().has(collectionKey(id));

// Its panel says it as well, but may have been closed by now.
function reportProblem({ id, queue }) {
  const { state: saving, problem, document } = queue.status();
  if (!['refused', 'gone'].includes(saving) || isBeingDeleted(id)) return;
  if (saving === 'refused' && id === state.openCollectionId) return;
  toast(t('toast.problemWith', { name: document.name, problem }), { type: 'error' });
}

/** @param {Kind} kind */
export function createHolder({
  kept,
  bodyOf,
  applyOperations,
  partsOf,
  learn,
  publish,
  dropped,
  isCurrent,
}) {
  function takeIn(entry, answer) {
    Object.assign(entry, partsOf(answer), { updatedAt: answer.collection.updatedAt });
    learn(entry, { document: answer.collection, answer });
  }

  function createEntry(answer) {
    const { id } = answer.collection;
    const entry = { id, mergeKey: '' };
    takeIn(entry, answer);
    entry.queue = createSaveQueue({
      document: answer.collection,
      send: async ({ saveId, revision, document }) => {
        const outcome = await saveCollection(id, {
          saveId,
          revision,
          collection: bodyOf(document),
        });
        // A higher one is another device's, which the queue reads next.
        if (outcome.answer?.revision === revision + 1) {
          entry.updatedAt = outcome.answer.updatedAt;
          learn(entry, { document, answer: outcome.answer });
        }
        return outcome;
      },
      reload: async () => {
        const outcome = await fetchCollection(id);
        if (!outcome.answer) return outcome;
        takeIn(entry, outcome.answer);
        return { answer: outcome.answer.collection };
      },
      applyOperations,
      schedule: (callback, delayMs) => {
        const timer = setTimeout(callback, delayMs);
        return () => clearTimeout(timer);
      },
      newSaveId: () => crypto.randomUUID(),
      keep: (unsaved) => kept.keep(id, unsaved),
      onChange: () => {
        reportProblem(entry);
        if (entry.queue.status().state === 'gone') drop(id);
        else publish(entry);
      },
      onMerge: ({ skipped }) => {
        entry.mergeKey = skipped.length > 0 ? 'collection.partlyMerged' : 'collection.alsoChanged';
      },
    });
    return entry;
  }

  /** Takes one that no longer exists off every screen, with what was not saved of it. */
  function drop(id) {
    held.get(id)?.queue.stop();
    held.delete(id);
    kept.keep(id, null);
    dropped(id);
  }

  async function read(id) {
    const documentBefore = documentOf(held.get(id));
    const outcome = await fetchCollection(id);
    const before = held.get(id);
    // Changed while it was read, saved or not: what is held knows more.
    const knowsMore = before && (isUnsaved(before) || documentOf(before) !== documentBefore);
    if (knowsMore || (before && outcome.answer && isCurrent(before, outcome.answer))) {
      if (outcome.answer) takeIn(before, outcome.answer);
      return { answer: before };
    }
    // Or the session has ended.
    if (!outcome.answer || !state.user) return outcome;
    before?.queue.stop();
    const entry = createEntry(outcome.answer);
    held.set(id, entry);
    publish(entry);
    const unsaved = kept.get(id);
    if (unsaved) entry.queue.resume(unsaved);
    return { answer: entry };
  }

  /**
   * Reads it in full, unless changes to it still wait for their save, and takes up what a page that
   * went away had not saved.
   *
   * @param {string} id @returns {Promise<import('../lib/saveQueue.js').Outcome>} never a rejection
   */
  function hold(id) {
    if (!reading.has(id)) {
      reading.set(
        id,
        read(id).finally(() => reading.delete(id)),
      );
    }
    return reading.get(id);
  }

  /** @returns {boolean} whether it was possible */
  function change(id, operation) {
    const entry = held.get(id);
    if (!entry) return false;
    entry.mergeKey = '';
    return entry.queue.change(operation);
  }

  return { held: (id) => held.get(id), hold, change, drop };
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
  const names = entriesToSave().map((entry) => documentOf(entry).name);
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

// A page that goes away may never come back to its timer.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'hidden') return;
  entriesToSave()
    .filter(({ queue }) => queue.status().state === 'open')
    .forEach(({ queue }) => queue.flush());
});
