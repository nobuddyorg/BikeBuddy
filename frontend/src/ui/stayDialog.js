// "Details" of a hotel: its booking and times, what else is worth knowing, its alternatives.
import * as i18n from './i18n.js';
import * as dom from './stayDom.js';
import { closeModal, openModal } from './modal.js';
import { openBookingPaste } from './pasteBooking.js';
import { openStayCompare } from './stayCompare.js';
import { trip } from './tripStore.js';

/**
 * Still to come: its fields and what is said about them, the alternatives, "Move" and "Remove".
 *
 * @param {{ stayId: string }} choice
 */
export function openStayDialog({ stayId }) {
  const stay = trip()?.stays.find(({ id }) => id === stayId);
  if (!stay) return;
  dom.stayTitle.textContent = stay.name || i18n.t('stay.unnamed');
  openModal(dom.stayModal);
}

export function setup() {
  dom.closeStayButton.addEventListener('click', () => closeModal(dom.stayModal));
  dom.pasteBookingButton.addEventListener('click', openBookingPaste);
  dom.compareStaysButton.addEventListener('click', openStayCompare);
}
