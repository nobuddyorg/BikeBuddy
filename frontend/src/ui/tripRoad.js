// What an open trip has beside its plan once it is ridden: the copy on this device, Today, the look back, the rides of its
// days and the photos that wait for one. tripPanel.js calls these two and knows nothing else of it.
import { leaveRides, offerRides } from './matchTours.js';
import { keepCopy } from './offlineCopy.js';
import { fetchRidden } from './plannedVsRidden.js';
import { leaveLookBackOfTrip, renderLookBack } from './lookBackEntry.js';
import { leaveToday, renderToday } from './todayEntry.js';
import { forgetViews } from './tripView.js';
import { leaveWaitingPhotos, showWaitingPhotos } from './waitingPhotos.js';

/** On each drawing of the open trip, after its map. @param {import('./tripKnown.js').Known} known */
export function showRoad(known) {
  keepCopy(known).catch((error) => console.warn(error));
  renderToday(known);
  renderLookBack(known);
  offerRides(known);
  fetchRidden(known);
  showWaitingPhotos(known);
}

/** For the panel that closes. */
export function leaveRoad() {
  leaveToday();
  leaveLookBackOfTrip();
  forgetViews();
  leaveRides();
  leaveWaitingPhotos();
}
