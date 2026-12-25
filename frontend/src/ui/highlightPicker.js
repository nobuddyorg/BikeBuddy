// The dialog with all photos of a collection: which are highlights, and which one is the cover.
import * as dom from './collectionDom.js';
import { setVisible } from './dom.js';
import { closeModal, openModal, wireModalClose } from './modal.js';

/** @typedef {{ tourId: string, imageId: string, url: string, thumbUrl: string }} Picture */

/** @type {(operation: { kind: string, tourId: string, imageId: string }) => boolean} */
let applyChange;

const closeHighlightPicker = () => closeModal(dom.highlightModal);

/**
 * @param {{
 *   tours: { id: string, name: string, images: { id: string }[] }[],
 *   highlights: { chosen: Picture[], suggested: Picture[], cover?: Picture },
 *   change: (operation: import('../lib/collections.js').Operation) => boolean,
 * }} choice as GET /collections/{id} answers the tours and highlights; `change` puts an operation into
 *   the save queue and answers whether it was possible
 */
export function openHighlightPicker({ tours, highlights, change }) {
  applyChange = change;
  const { chosen, suggested } = highlights;
  setVisible(dom.highlightNone, tours.length === 0 || chosen.length + suggested.length === 0);
  openModal(dom.highlightModal);
}

dom.highlightTours.addEventListener('click', ({ target }) => {
  const { kind, tourId, imageId } = target.closest('button')?.dataset ?? {};
  if (kind) applyChange({ kind, tourId, imageId });
});
wireModalClose({
  modal: dom.highlightModal,
  closeButton: dom.closeHighlightsButton,
  onClose: closeHighlightPicker,
});
