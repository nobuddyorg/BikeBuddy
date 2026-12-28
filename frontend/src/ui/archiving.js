// Putting a collection or a trip into the archive, and taking it out again: it stays as it is, and is only listed elsewhere.
import * as i18n from './i18n.js';
import { focusCard } from './collectionsPage.js';
import { state } from './state.js';
import { toast } from './toast.js';
import { scheduleUndoable } from './undoableAction.js';

const t = i18n.t;

/** @param {HTMLElement} button @param {{ archived?: boolean }} document of the open one */
export function renderArchiveButton(button, { archived }) {
  button.textContent = t(archived ? 'archive.takeOut' : 'archive.put');
}

/**
 * Puts the open one into the archive, or back if it is there.
 *
 * @param {{
 *   document: { archived?: boolean }, change: (id: string, operation: object) => boolean, close: () => void,
 * }} open `close` closes its panel
 */
export function toggleArchived({ document, change, close }) {
  const id = state.openCollectionId;
  const move = (archived) => change(id, { kind: 'archive', archived });
  if (document.archived) {
    if (move(false)) toast(t('archive.undone'), { type: 'success' });
    return;
  }
  if (!move(true)) return;
  close();
  scheduleUndoable({
    message: t('archive.done'),
    commit: () => {},
    revert: () => {
      move(false);
      focusCard(id);
    },
  });
  focusCard(id);
}
