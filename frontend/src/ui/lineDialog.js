// What the dialogs of the list, the costs and the papers share: they show the open trip as it is, line by
// line, and a line is changed in its place, as nothing opens over a dialog.
import { createIcon, createTextSpan, isHidden } from './dom.js';
import { whenSessionEnds } from './dialogTalk.js';
import { TRIP_CHANGED, whenAnnounced } from './events.js';
import { closeModal, openModal, wireModalClose } from './modal.js';
import { state } from './state.js';
import { trip } from './tripStore.js';

/** The `data-edit` of the button that adds a line. */
export const NEW_LINE = 'new';

/**
 * @param {{ modal: HTMLElement, closeButton: HTMLElement, render: () => void, forget: () => void }} parts
 *   `forget` takes out what was typed, before another trip or another rider is shown
 * @returns {() => void} opens it for the open trip
 */
export function createLineDialog({ modal, closeButton, render, forget }) {
  let shownTripId = '';
  const close = () => closeModal(modal);
  wireModalClose({ modal, closeButton, onClose: close });
  whenAnnounced(TRIP_CHANGED, () => {
    if (isHidden(modal)) return;
    if (trip()) render();
    else close();
  });
  whenSessionEnds(forget);
  return () => {
    if (state.openCollectionId !== shownTripId) forget();
    shownTripId = state.openCollectionId;
    render();
    openModal(modal);
  };
}

/**
 * One form that unfolds in the line it is about.
 *
 * @param {{ form: HTMLElement, holder: HTMLElement, cancelButton?: HTMLElement, elsewhere: HTMLElement,
 *   render: () => void }} parts `holder` keeps it out of sight, `elsewhere` takes the focus where the line
 *   is gone; `render` draws the lines, each with `placeIn`. Without a `cancelButton` the one that unfolds it
 *   folds it too
 */
export function createLineForm({ form, holder, cancelButton, elsewhere, render }) {
  let place = '';
  // What was in the fields as it unfolded.
  let filled = '';
  const fields = () =>
    JSON.stringify([...form.querySelectorAll('input')].map(({ value }) => value.trim()));
  const root = holder.parentElement;

  /** @param {string} [key] of the line that gets the focus */
  function fold(key = place) {
    place = '';
    holder.append(form);
    render();
    const buttons = [...root.querySelectorAll('[data-edit]')];
    const button = buttons.find(({ dataset }) => dataset.edit === key);
    (button ?? elsewhere).focus();
  }

  cancelButton?.addEventListener('click', () => fold());
  return {
    /** The key of the line it is in, '' for none. */
    place: () => place,
    unfold(key) {
      place = key;
      filled = fields();
      render();
      const first = [...form.querySelectorAll('input')].find(({ offsetParent }) => offsetParent);
      first.focus();
      form.scrollIntoView({ block: 'nearest' });
    },
    fold,
    /** Saves what was typed before another line takes its place; `false` where it cannot be saved, and the form says why. */
    leave() {
      // Without its line, which another device took away, there is nothing to save.
      const isLeft = () => place === '' || !form.isConnected || fields() === filled;
      if (!isLeft()) form.requestSubmit();
      return isLeft();
    },
    /** Without moving the focus, for a dialog that starts anew. */
    reset() {
      place = '';
      holder.append(form);
    },
    /** @param {HTMLElement} line @param {string} key */
    placeIn(line, key) {
      const isHere = key === place;
      line.classList.toggle('is-edited', isHere);
      if (isHere && form.parentElement !== line) line.append(form);
    },
  };
}

/** @typedef {{ key: string, label: string, onClick: () => void }} Edit */

/** @param {Edit} edit */
function createButton({ key, label, onClick }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.edit = key;
  button.title = label;
  button.addEventListener('click', onClick);
  return button;
}

/** @param {Edit & { icon?: string }} edit */
export function createEditButton({ icon = 'write', ...edit }) {
  const button = createButton(edit);
  button.className = 'btn btn-ghost icon-btn line-edit';
  button.setAttribute('aria-label', edit.label);
  button.append(createIcon(icon));
  return button;
}

/** The line itself is what is tapped to change it. @param {Edit} edit */
export function createLineButton(edit) {
  const button = createButton(edit);
  button.classList.add('line-btn');
  return button;
}

/** @param {{ testid: string, content: Element[] }} line */
export function createLine({ testid, content }) {
  const line = document.createElement('li');
  line.className = 'line-row';
  line.dataset.testid = testid;
  const shown = document.createElement('div');
  shown.className = 'line-shown';
  shown.append(...content);
  line.append(shown);
  return line;
}

/** A name with a quiet line below it. @param {{ element?: HTMLElement, name: string, note: string }} text */
export function createLineText({ element = document.createElement('div'), name, note }) {
  element.classList.add('line-text');
  element.append(createTextSpan('line-name', name));
  if (note) element.append(' ', createTextSpan('line-note', note));
  return element;
}

/** Spaces alone are no text. @param {HTMLFormElement} form */
export function isFilled(form) {
  for (const input of form.querySelectorAll('input')) input.value = input.value.trim();
  return form.reportValidity();
}
