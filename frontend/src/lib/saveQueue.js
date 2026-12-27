// @ts-check

/**
 * @template O
 * @typedef {{ saveId: string, revision: number, document: any, operations: O[] }} Save one save as it is
 *   sent, however often: the API knows its id again when only the answer got lost
 */
/**
 * @template O
 * @typedef {{ sending: Save<O> | null, open: O[] }} Unsaved
 */
/**
 * @typedef {{ answer?: any, status?: number, problem?: string, retryAfterMs?: number }} Outcome an answer,
 *   or the status and the message of a refusal; neither without a connection. Never a rejection.
 */
/** @typedef {'saved' | 'open' | 'saving' | 'retrying' | 'waiting' | 'signedOut' | 'refused' | 'gone'} State 'waiting' for a network, until `flush` */

const SAVE_DELAY_MS = 800;
const FIRST_RETRY_MS = 2000;
const LONGEST_RETRY_MS = 60_000;

const UNAUTHORIZED = 401;
const NOT_FOUND = 404;
const CONFLICT = 409;
// Refusals that end by themselves; any other says the same to the same request.
const PASSING_REFUSALS = [408, CONFLICT, 429];

const isFinal = (/** @type {number} */ status) =>
  status >= 400 && status < 500 && !PASSING_REFUSALS.includes(status);

/** @returns {State} */
function stateAfter(/** @type {Outcome} */ { status = 0 }) {
  if (status === UNAUTHORIZED) return 'signedOut';
  if (status === NOT_FOUND) return 'gone';
  return isFinal(status) ? 'refused' : 'retrying';
}

const retryDelayMs = (/** @type {number} */ failures) =>
  Math.min(LONGEST_RETRY_MS, FIRST_RETRY_MS * 2 ** (failures - 1));

/**
 * Saves a document by itself while it is changed, one request at a time. A change is an operation,
 * plain data, so it can be applied again to what another device has saved in the meantime.
 *
 * @template {{ revision: number }} D
 * @template O
 * @param {{
 *   document: D,
 *   send: (save: { saveId: string, revision: number, document: D }) => Promise<Outcome>,
 *   reload: () => Promise<Outcome>,
 *   applyOperations: (document: D, operations: O[]) => { document: D, skipped: O[] },
 *   schedule: (callback: () => void, delayMs: number) => () => void,
 *   newSaveId: () => string,
 *   isOffline: () => boolean,
 *   keep: (unsaved: Unsaved<O> | null) => void,
 *   onChange: () => void,
 *   onMerge: (merge: { skipped: O[] }) => void,
 * }} options `document` as loaded; `reload` answers it anew; `schedule` answers how to cancel;
 *   while it `isOffline` nothing is sent, and `flush` is due once it is not; `keep`
 *   holds what a page that goes away must not lose, null for nothing; `onMerge` hears that another
 *   device had changed it, and which operations no longer fitted
 */
export function createSaveQueue({
  document,
  send,
  reload,
  applyOperations,
  schedule,
  newSaveId,
  isOffline,
  keep,
  onChange,
  onMerge,
}) {
  // As on screen: with every operation, saved or not.
  let current = document;
  let { revision } = document;
  /** @type {O[]} */
  let open = [];
  /** @type {Save<O> | null} */
  let sending = null;
  /** @type {State} */
  let state = 'saved';
  let problem = '';
  let failures = 0;
  let cancelTimer = () => {};
  /** @type {Promise<void> | null} */
  let running = null;
  let isStopped = false;

  const isUnsaved = () => sending !== null || open.length > 0;
  /** @returns {O[]} what a save without an answer holds, and what has changed since */
  const allOperations = () => [...(sending?.operations ?? []), ...open];

  function show(/** @type {State} */ next, message = '') {
    if (isStopped) return;
    state = next;
    problem = message;
    keep(isUnsaved() ? { sending, open } : null);
    onChange();
  }

  function saveIn(/** @type {number} */ delayMs) {
    cancelTimer();
    if (!isStopped) cancelTimer = schedule(save, delayMs);
  }

  /** @param {D} loaded @param {O[]} operations @returns {O[]} those that no longer fit, given up */
  function applyAgain(loaded, operations) {
    const applied = applyOperations(loaded, operations);
    current = applied.document;
    open = operations.filter((operation) => !applied.skipped.includes(operation));
    return applied.skipped;
  }

  async function sendNext() {
    if (sending === null) {
      sending = { saveId: newSaveId(), revision, document: current, operations: open };
      open = [];
    }
    show('saving');
    const { saveId, revision: savedOver, document: sent } = sending;
    const outcome = await send({ saveId, revision: savedOver, document: sent });
    if (outcome.answer) {
      // Not the answered one: that is higher if another device has saved since, and isOutdated tells.
      revision = savedOver + 1;
      sending = null;
    }
    return outcome;
  }

  const isOutdated = (/** @type {Outcome} */ { status, answer }) =>
    status === CONFLICT || answer?.revision > revision;

  /** @param {Outcome} outcome of the save that found out @returns {Promise<Outcome>} */
  async function sendMerged(outcome) {
    const fresh = await reload();
    // What is stored already stays saved; the next save finds out again.
    if (isStopped || !fresh.answer) return outcome.answer ? outcome : fresh;
    ({ revision } = fresh.answer);
    const skipped = applyAgain(fresh.answer, allOperations());
    sending = null;
    onMerge({ skipped });
    return isUnsaved() ? sendNext() : fresh;
  }

  function settle(/** @type {Outcome} */ outcome) {
    if (outcome.answer) {
      failures = 0;
      show(isUnsaved() ? 'open' : 'saved');
      if (isUnsaved()) saveIn(SAVE_DELAY_MS);
      return;
    }
    const next = stateAfter(outcome);
    // Sent anew as a whole with the next change, which may be what puts it right.
    if (next === 'refused') [open, sending] = [allOperations(), null];
    if (next === 'gone') [open, sending] = [[], null];
    if (next === 'retrying' && isOffline()) return show('waiting');
    show(next, outcome.problem);
    if (next === 'retrying') {
      failures += 1;
      saveIn(Math.max(retryDelayMs(failures), outcome.retryAfterMs ?? 0));
    }
  }

  async function exchange() {
    const outcome = await sendNext();
    settle(isOutdated(outcome) ? await sendMerged(outcome) : outcome);
  }

  function save() {
    cancelTimer();
    if (isStopped || !isUnsaved()) return Promise.resolve();
    if (!running && isOffline()) {
      show('waiting');
      return Promise.resolve();
    }
    running ??= exchange().finally(() => {
      running = null;
    });
    return running;
  }

  return {
    /** @param {O} operation @returns {boolean} whether it was possible */
    change(operation) {
      const changed = applyOperations(current, [operation]);
      if (state === 'gone' || changed.skipped.length > 0) return false;
      current = changed.document;
      open = [...open, operation];
      if (['saved', 'open', 'refused'].includes(state)) {
        show('open');
        saveIn(SAVE_DELAY_MS);
      } else {
        // It goes with the next save: after this one, the next try, the network or the sign-in.
        show(state, problem);
      }
      return true;
    },

    /** Saves at once, also after a sign-in or when the rider asks to; answers whether all is saved. */
    async flush() {
      do await save();
      while (state === 'open' && !isStopped);
      return state === 'saved';
    },

    /** Takes up what `keep` held when the page went away. @param {Unsaved<O>} unsaved */
    resume(unsaved) {
      ({ sending } = unsaved);
      // The loaded document may hold that save already, if only its answer got lost.
      const skipped = applyAgain(sending?.document ?? current, unsaved.open);
      if (skipped.length > 0) onMerge({ skipped });
      if (!isUnsaved()) show('saved');
      return save();
    },

    /** For good, as at a sign-out: an answer still on its way changes nothing any more. */
    stop() {
      isStopped = true;
      cancelTimer();
    },

    /** `revision` is that of the last version saved, and `unsaved` how many changes came since. */
    status: () => ({
      state,
      problem,
      document: current,
      revision,
      unsaved: allOperations().length,
    }),
  };
}
