// Where to sleep after a day: by typing, from a list of hotels nearby, or pushed along the route.
import { dayNumbers } from '../lib/tripDays.js';
import * as i18n from './i18n.js';
import * as dom from './stayDom.js';
import { closeModal, openModal } from './modal.js';
import { createPlaceField } from './placeField.js';
import { showPushNight } from './pushNight.js';
import { trip } from './tripStore.js';

const t = i18n.t;

let search;

/**
 * Still to come: taking the place that was found, all nights or one, "Hotels nearby", back at the
 * start and open, what changes for the days beside.
 *
 * @param {{ dayId: string }} night
 */
export function openMoveNightDialog({ dayId }) {
  search.clear();
  showPushNight({ routes: [] });
  dom.moveNightNow.textContent = t('trip.day', { number: dayNumbers(trip()).get(dayId) });
  openModal(dom.moveNightModal);
}

export function setup() {
  search = createPlaceField({
    container: dom.moveNightSearch,
    label: t('stay.search'),
    onPick: () => {},
  });
  dom.closeMoveNightButton.addEventListener('click', () => closeModal(dom.moveNightModal));
}
