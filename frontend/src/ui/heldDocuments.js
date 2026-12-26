// The collections and trips this page has read in full, each with the queue that saves it.
import { collectionKey } from '../lib/collectionSummaries.js';
import { createSaveQueue } from '../lib/saveQueue.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import { offline } from './offlineState.js';
import { toast } from './toast.js';
import { pendingKeys } from './undoableAction.js';
import { fetchCollection, saveCollection } from './collectionRequests.js';

const t = i18n.t;

const SIGN_OUT_SAVE_WAIT_MS = 5000;
const NOT_FOUND = 404;

/**
 * @typedef {{ id: string, queue: ReturnType<typeof createSaveQueue>, updatedAt: string, asOf: Date,
 *   mergeKey: string }
 *   & Record<string, any>} Entry `mergeKey` names the notice after another device changed it too, and
 *   `asOf` is when the API last told how it is
 */
/**
 * @typedef {{
 *   kept: { whenRead: () => Promise<void>, get: (id: string) => object,
 *     keep: (id: string, unsaved: object | null) => void },
 *   copyOf?: (id: string) => Promise<{ answer: object, copiedAt: Date } | undefined>,
 *   bodyOf: (document: object) => object,
 *   applyOperations: Function,
 *   partsOf: (answer: object) => object,
 *   learn: (entry: Entry, exchange: { document: object, answer: object }) => void,
 *   publish: (entry: Entry) => void,
 *   dropped: (id: string) => void,
 *   isCurrent: (entry: Entry, answer: object) => boolean,
 * }} Kind what is particular to collections or to trips: `copyOf` what this device has of it, for a
 *   rider who should not have to wait, or has no network; `partsOf` what an entry holds beside its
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
  copyOf = async () => undefined,
  bodyOf,
  applyOperations,
  partsOf,
  learn,
  publish,
  dropped,
  isCurrent,
}) {
  function takeIn(entry, answer, asOf = new Date()) {
    Object.assign(entry, partsOf(answer), { updatedAt: answer.collection.updatedAt, asOf });
    learn(entry, { document: answer.collection, answer });
  }

  function createEntry(answer, asOf) {
    const { id } = answer.collection;
    const entry = { id, mergeKey: '' };
    takeIn(entry, answer, asOf);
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
          Object.assign(entry, { updatedAt: outcome.answer.updatedAt, asOf: new Date() });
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
      isOffline: () => offline.since() !== undefined,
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

  /** Shows it, with what a page that went away had not saved of it. */
  function take(answer, asOf) {
    const entry = createEntry(answer, asOf);
    held.set(entry.id, entry);
    entry.readAgain = () => readAgain(entry.id);
    publish(entry);
    const unsaved = kept.get(entry.id);
    if (unsaved) entry.queue.resume(unsaved);
    return entry;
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
    return { answer: take(outcome.answer) };
  }

  /** While it is on the screen already. */
  async function readAgain(id) {
    const { status, problem } = await read(id);
    if (status === NOT_FOUND) {
      toast(problem, { type: 'error' });
      drop(id);
    }
  }

  async function readFirst(id) {
    const [copy] = await Promise.all([copyOf(id), kept.whenRead()]);
    if (!copy || held.has(id) || !state.user) return read(id);
    const answer = take(copy.answer, copy.copiedAt);
    if (!offline.since()) readAgain(id);
    return { answer };
  }

  /**
   * Reads it in full, unless changes to it still wait for their save, and takes up what a page that
   * went away had not saved. What this device has a copy of is there at once, and read behind it.
   *
   * @param {string} id @returns {Promise<import('../lib/saveQueue.js').Outcome>} never a rejection
   */
  function hold(id) {
    if (!reading.has(id)) {
      const asked = held.has(id) ? read(id) : readFirst(id);
      reading.set(
        id,
        asked.finally(() => reading.delete(id)),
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

/** Saves what waits, for a while. @returns {Promise<string[]>} the names of what could not be saved */
export async function saveAll() {
  if (entriesToSave().length === 0) return [];
  const waitedLongEnough = new Promise((resolve) => setTimeout(resolve, SIGN_OUT_SAVE_WAIT_MS));
  await Promise.race([
    Promise.all(entriesToSave().map(({ queue }) => queue.flush())),
    waitedLongEnough,
  ]);
  return entriesToSave().map((entry) => documentOf(entry).name);
}

/** With the network back: sends what waited, and reads anew what may have changed meanwhile. */
export const catchUp = () =>
  Promise.all(
    [...held.values()].map((entry) => (isUnsaved(entry) ? entry.queue.flush() : entry.readAgain())),
  );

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
