// A trip out of an answer the rider brings from any AI, or any other text.
import * as dom from './newTripDom.js';
import { closeModal, openModal } from './modal.js';

/**
 * Still to come: the question to copy (lib/itineraryQuestion.js), reading the answer
 * (lib/itineraryText.js), and the list of places to check before "Create trip".
 */
export function openTripFromText() {
  openModal(dom.tripTextModal);
}

dom.closeTripTextButton.addEventListener('click', () => closeModal(dom.tripTextModal));
