// A hotel beside its alternatives.
import * as dom from './stayDom.js';
import { closeModal, openModal } from './modal.js';

/** Still to come: the hotels with price, times and what the days change (lib/detour.js), "Take this one". */
export function openStayCompare() {
  openModal(dom.stayCompareModal);
}

dom.closeStayCompareButton.addEventListener('click', () => closeModal(dom.stayCompareModal));
