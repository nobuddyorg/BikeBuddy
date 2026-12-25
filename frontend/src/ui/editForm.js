import { closeModal, openModal } from './modal.js';

/**
 * A dialog whose fields wait for "Save". Closed without it, it still has what was typed the next time
 * it opens for the same thing; so a press beside it does nothing.
 *
 * @param {{ modal: HTMLElement, closeButton: HTMLElement, form: HTMLElement,
 *   inputs: Record<string, HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement> }} parts
 * @returns {(opening: { key: string, values: Record<string, string>,
 *   onSave: (changed: Record<string, string>) => void }) => void} opens it; `onSave` hears of the fields
 *   that were changed only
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

  closeButton.addEventListener('click', () => closeModal(modal));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const changed = Object.fromEntries(changes());
    const { onSave } = draft;
    draft = { key: '' };
    closeModal(modal);
    onSave(changed);
  });

  return ({ key, values, onSave }) => {
    if (draft.key !== key || changes().length === 0) {
      for (const name of names) inputs[name].value = values[name];
      draft = { key, filled: typed() };
    }
    draft.onSave = onSave;
    openModal(modal);
  };
}
