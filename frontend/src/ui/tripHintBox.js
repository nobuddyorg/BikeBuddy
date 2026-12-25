import { hideElement } from './dom.js';
import * as dom from './tripDom.js';

/**
 * "Worth a look": at most two hints with a button each, the others behind "All".
 *
 * Still to come: the loads of the days (lib/dayLoad.js), the bookings (lib/bookingFit.js) and from
 * them the hints (lib/tripHints.js), said by `tripWords().hint`.
 */
export function renderHints() {
  hideElement(dom.tripHints);
}
