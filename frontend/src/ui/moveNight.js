// Where to sleep after a day: by typing, from a list of hotels nearby, or pushed along the route.
import { editStay, setNight } from '../lib/tripChanges.js';
import { dayNumbers } from '../lib/tripDays.js';
import * as i18n from './i18n.js';
import * as dom from './stayDom.js';
import { closeModal, openModal } from './modal.js';
import { createPlaceField } from './placeField.js';
import { showPushNight } from './pushNight.js';
import { trip } from './tripStore.js';
import { applyChange } from './tripTalk.js';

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

/**
 * Still to come: all nights or one, what changes for the days beside, Undo in the notice.
 *
 * @param {{ dayId: string, place: import('../lib/tripDays.js').Place }} night
 */
export function moveNightTo({ dayId, place }) {
  const { stayId } = trip().days.find(({ id }) => id === dayId).end;
  const newStayId = crypto.randomUUID();
  const changes = { address: '', ...place };
  const operation = stayId
    ? editStay(trip(), { stayId, changes, newStayId })
    : setNight(trip(), {
        dayId,
        stay: { note: '', status: 'idea', ...changes, id: newStayId },
        scope: 'run',
      });
  applyChange(operation, { label: t(stayId ? 'trip.did.nightMoved' : 'trip.did.nightChosen') });
}

export function setup() {
  search = createPlaceField({
    container: dom.moveNightSearch,
    label: t('stay.search'),
    onPick: () => {},
  });
  dom.closeMoveNightButton.addEventListener('click', () => closeModal(dom.moveNightModal));
}
