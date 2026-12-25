// The dialog that puts tours into collections, one that exists or a new one.
import * as dom from './collectionDom.js';
import { closeModal, openModal, wireModalClose } from './modal.js';

const closeCollectionPicker = () => closeModal(dom.collectionPickerModal);

/**
 * A tick says that all these tours are in a collection, a dash that some are. Each change saves by
 * itself.
 *
 * @param {{ tourIds: string[] }} choice without a tour only the form for a new collection
 */
export function openCollectionPicker({ tourIds }) {
  dom.collectionPickerList.replaceChildren();
  dom.collectionPickerModal.dataset.tourCount = String(tourIds.length);
  openModal(dom.collectionPickerModal);
}

wireModalClose({
  modal: dom.collectionPickerModal,
  closeButton: dom.closeCollectionPickerButton,
  onClose: closeCollectionPicker,
});
