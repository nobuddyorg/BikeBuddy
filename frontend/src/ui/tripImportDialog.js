// A trip out of saved plans or GPX files, a day each (lib/tripImport.js).
import * as dom from './newTripDom.js';
import { closeModal, openModal } from './modal.js';

/** Still to come: the plans in their order, from the list or those that are selected. */
export function openTripFromPlans() {
  openModal(dom.tripPlansModal);
}

/** Still to come: reading the files, exact or movable, split or not, and what was left out. */
export function openTripFromGpx() {
  openModal(dom.tripGpxModal);
}

dom.closeTripPlansButton.addEventListener('click', () => closeModal(dom.tripPlansModal));
dom.closeTripGpxButton.addEventListener('click', () => closeModal(dom.tripGpxModal));
