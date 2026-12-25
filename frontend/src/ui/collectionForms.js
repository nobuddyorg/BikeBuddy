// The dialogs with text fields: name and description of a collection, and what is written about a ride.
import * as i18n from './i18n.js';
import * as dom from './collectionDom.js';
import { closeModal, openModal } from './modal.js';

const t = i18n.t;

/**
 * A dialog whose fields wait for "Save". Closed without it, it still has what was typed the next time
 * it opens for the same thing; so a press beside it does nothing.
 *
 * @param {{ modal: HTMLElement, closeButton: HTMLElement, form: HTMLElement,
 *   inputs: Record<string, HTMLInputElement | HTMLTextAreaElement> }} parts
 */
function createForm({ modal, closeButton, form, inputs }) {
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

const openEditForm = createForm({
  modal: dom.collectionEditModal,
  closeButton: dom.closeCollectionEditButton,
  form: dom.collectionEditForm,
  inputs: {
    name: dom.collectionEditNameInput,
    description: dom.collectionEditDescriptionInput,
  },
});

const openWritingForm = createForm({
  modal: dom.tourTextModal,
  closeButton: dom.closeTourTextButton,
  form: dom.tourTextForm,
  inputs: {
    title: dom.tourTextHeadingInput,
    text: dom.tourTextBodyInput,
    quote: dom.tourTextQuoteInput,
  },
});

/** @param {{ collection: { id: string, name: string, description: string }, change: (operation: object) => void }} edited */
export function editCollection({ collection, change }) {
  const { id, name, description } = collection;
  openEditForm({
    key: id,
    values: { name, description },
    onSave: (changed) => {
      if (changed.name) change({ kind: 'rename', name: changed.name });
      if (changed.description !== undefined) {
        change({ kind: 'describe', description: changed.description });
      }
    },
  });
}

const NOTHING_WRITTEN = { title: '', text: '', quote: '' };

/** @param {{ collection: object, ride: { tour: object, number: number }, change: (operation: object) => void }} about */
export function writeAboutRide({ collection, ride: { tour, number }, change }) {
  const written = collection.texts.find(({ tourId }) => tourId === tour.id);
  dom.tourTextAbout.textContent = `${t('collection.tourNumber', { number })} · ${tour.name}`;
  openWritingForm({
    key: `${collection.id}/${tour.id}`,
    values: written ?? NOTHING_WRITTEN,
    onSave: (texts) => {
      if (Object.keys(texts).length > 0) change({ kind: 'write', tourId: tour.id, texts });
    },
  });
}
