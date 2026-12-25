// The dialog that makes a picture to share of one tour or of a collection.
import * as dom from './collectionDom.js';
import { closeModal, openModal, wireModalClose } from './modal.js';
import { drawSharePicture, handOverPicture } from './sharePicture.js';

/** @typedef {{ tourId: string, imageId: string, url: string, thumbUrl: string }} Picture */
/**
 * @typedef {{
 *   tour: import('../lib/collections.js').Tour, number: number, colour: string, dashed: boolean,
 * }} Ride
 */

let title = '';

const closeShareDialog = () => closeModal(dom.shareModal);

/**
 * Reads the lines of these rides, and the homes to hide, from all of the rider's tours itself: a
 * caller could forget a home. Without the map's data no picture may leave the dialog with home hidden.
 *
 * @param {{ title: string, rides: Ride[], photos: Picture[] }} content `rides` as collectionRides
 *   answers them, a single one without its number on the line; `photos` to choose from, the best first
 */
export async function openShareDialog(content) {
  ({ title } = content);
  openModal(dom.shareModal);
  await drawSharePicture({ canvas: dom.sharePreview, ...content });
}

dom.shareForm.addEventListener('submit', (event) => {
  event.preventDefault();
  handOverPicture({ canvas: dom.sharePreview, title });
});
wireModalClose({
  modal: dom.shareModal,
  closeButton: dom.closeShareButton,
  onClose: closeShareDialog,
});
