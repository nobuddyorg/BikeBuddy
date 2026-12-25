// Booking details out of a pasted text, read on the device (lib/bookingText.js) and stored only after
// the rider has looked at them.
import * as dom from './stayDom.js';
import { closeModal, openModal } from './modal.js';

/** Still to come: reading the text, the found details to check, and taking them over. */
export function openBookingPaste() {
  openModal(dom.pasteBookingModal);
}

dom.closePasteBookingButton.addEventListener('click', () => closeModal(dom.pasteBookingModal));
