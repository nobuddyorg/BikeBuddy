// Deleting a collection or a trip: gone for the rider at once, for good once the Undo window ends.
import { collectionKey } from '../lib/collectionSummaries.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import { deleteCollection } from './collectionRequests.js';
import { removeSummary, showSummary, summaryOf } from './collectionSummaries.js';
import { confirmDialog } from './confirm.js';
import { toast } from './toast.js';
import { scheduleUndoable } from './undoableAction.js';

const t = i18n.t;

function scheduleRemoval({ summary, message, drop, focusRow }) {
  const { id, name } = summary;
  const putBack = () => {
    // Signed out meanwhile: the next person at this browser sees none of it.
    if (state.user) showSummary(summary);
  };
  scheduleUndoable({
    keys: [collectionKey(id)],
    message,
    commit: async () => {
      const { problem } = await deleteCollection(id);
      if (!problem) {
        drop(id);
        return;
      }
      putBack();
      if (state.user) toast(t('toast.problemWith', { name, problem }), { type: 'error' });
    },
    revert: () => {
      putBack();
      focusRow(id);
    },
  });
  removeSummary(id);
}

/**
 * Asks first, about the open one.
 *
 * @param {{
 *   title: string, message: string, deleted: string, close: () => void, drop: (id: string) => void,
 *   focusRow: (id: string) => void,
 * }} removal `deleted` is what the notice with Undo says; `close` closes the panel, `drop` lets go of
 *   what this page has read of it
 */
export async function askToDelete({ title, message, deleted, close, drop, focusRow }) {
  const id = state.openCollectionId;
  const confirmed = await confirmDialog({ title, message, confirmLabel: t('common.delete') });
  // The session may have ended behind the question.
  if (!confirmed || state.openCollectionId !== id) return;
  const summary = summaryOf(id);
  close();
  scheduleRemoval({ summary, message: deleted, drop, focusRow });
  focusRow(id);
}
