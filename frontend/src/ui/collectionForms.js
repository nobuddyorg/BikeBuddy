// The dialogs with text fields: name and description of a collection, and what is written about a ride.
import * as i18n from './i18n.js';
import * as dom from './collectionDom.js';
import { createForm } from './editForm.js';

const t = i18n.t;

const { open: openEditForm } = createForm({
  modal: dom.collectionEditModal,
  closeButton: dom.closeCollectionEditButton,
  form: dom.collectionEditForm,
  inputs: {
    name: dom.collectionEditNameInput,
    description: dom.collectionEditDescriptionInput,
  },
});

const { open: openWritingForm } = createForm({
  modal: dom.tourTextModal,
  closeButton: dom.closeTourTextButton,
  form: dom.tourTextForm,
  inputs: {
    title: dom.tourTextHeadingInput,
    text: dom.tourTextBodyInput,
    quote: dom.tourTextQuoteInput,
  },
});

/**
 * Of a collection or a trip.
 *
 * @param {{ collection: { id: string, kind: string, name: string, description: string },
 *   change: (operation: object) => void }} edited
 */
export function editCollection({ collection, change }) {
  const { id, kind, name, description } = collection;
  dom.collectionEditTitle.textContent = t(
    kind === 'trip' ? 'trip.editTitle' : 'collection.editTitle',
  );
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
