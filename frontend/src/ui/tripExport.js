// A trip taken along: into the calendar, the satnav, or to somebody else.
import * as dom from './newTripDom.js';
import { closeModal, openModal } from './modal.js';

/** Still to come: the four downloads and what they leave out. */
export function openExportDialog() {
  openModal(dom.tripExportModal);
}

export function setup() {
  dom.closeTripExportButton.addEventListener('click', () => closeModal(dom.tripExportModal));
}
