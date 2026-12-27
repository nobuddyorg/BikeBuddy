import { closeModal, openModal } from './modal.js';

/** @typedef {{ key: string, values: Record<string, string>, onSave: (changed: Record<string, string>) => void }} Opening `onSave` hears of the fields that were changed only */

/**
 * A dialog whose fields wait for "Save". Closed without it, it still has what was typed the next time
 * it opens for the same thing; so a press beside it does nothing.
 *
 * @param {{ modal: HTMLElement, closeButton: HTMLElement, form: HTMLElement,
 *   inputs: Record<string, HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement> }} parts
 * @returns {{ open: (opening: Opening) => { isKept: boolean }, save: () => void }} `isKept`: it has what
 *   was typed before; `save` leaves it open, for a dialog on top of it
 */
export function createForm({ modal, closeButton, form, inputs }) {
  const names = Object.keys(inputs);
  let draft = { key: '' };

  // Read from the inputs, as a text area turns the line breaks of a stored text into its own.
  const typed = () => Object.fromEntries(names.map((name) => [name, inputs[name].value.trim()]));
  const changes = () => {
    const now = typed();
    return names
      .filter((name) => now[name] !== draft.filled[name])
      .map((name) => [name, now[name]]);
  };

  function save() {
    const changed = Object.fromEntries(changes());
    draft.filled = typed();
    draft.onSave(changed);
  }

  closeButton.addEventListener('click', () => closeModal(modal));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const changed = Object.fromEntries(changes());
    const { onSave } = draft;
    draft = { key: '' };
    closeModal(modal);
    onSave(changed);
  });

  function open({ key, values, onSave }) {
    const isKept = draft.key === key && changes().length > 0;
    if (!isKept) {
      for (const name of names) inputs[name].value = values[name];
      draft = { key, filled: typed() };
    }
    draft.onSave = onSave;
    openModal(modal);
    return { isKept };
  }

  return { open, save };
}
