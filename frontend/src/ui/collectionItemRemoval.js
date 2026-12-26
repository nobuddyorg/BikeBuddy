// Takes rides or planned routes out of a collection, with Undo.
import { undoRemoval } from '../lib/collectionUndo.js';
import * as i18n from './i18n.js';
import { changeCollection, heldCollection } from './collectionSaving.js';
import { scheduleUndoable } from './undoableAction.js';

/** @param {{ collectionId: string, itemIds: string[], onUndone: () => void }} removal of a collection that is held */
export function removeItems({ collectionId, itemIds, onUndone }) {
  const { document: before } = heldCollection(collectionId).queue.status();
  changeCollection(collectionId, { kind: 'remove', itemIds });
  scheduleUndoable({
    message: i18n.t('collection.removed', { name: before.name }),
    commit: () => {},
    revert() {
      undoRemoval(before, itemIds).forEach((operation) =>
        changeCollection(collectionId, operation),
      );
      onUndone();
    },
  });
}
