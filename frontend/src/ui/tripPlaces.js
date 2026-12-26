// The dialog that asks for a place by its name: another stop, or another start of the trip.
import { stopIndexFor } from '../lib/dayPlaces.js';
import { cutText } from '../lib/format.js';
import { insertStop, setStart } from '../lib/tripChanges.js';
import { dayNumbers, readDays } from '../lib/tripDays.js';
import { MAX_NAME_LENGTH } from '../lib/tripLimits.js';
import * as i18n from './i18n.js';
import * as dom from './tripDom.js';
import { closeModal, openModal, wireModalClose } from './modal.js';
import { createPlaceField } from './placeField.js';
import { selectInTrip } from './tripSelection.js';
import { trip } from './tripStore.js';
import { applyChange } from './tripTalk.js';

const t = i18n.t;

/** What a search has found, as the trip stores a place. */
export const asPlace = ({ name, lat, lon }) => ({ name: cutText(name, MAX_NAME_LENGTH), lat, lon });

let take = () => {};

const close = () => closeModal(dom.tripPlaceModal);

/** @param {{ title: string, onPick: (place: import('../lib/tripDays.js').Place) => void }} question */
function askForPlace({ title, onPick }) {
  dom.tripPlaceTitle.textContent = title;
  take = onPick;
  const { input } = createPlaceField({
    container: dom.tripPlaceSearch,
    label: t('planner.searchLabel'),
    onPick: (place) => {
      close();
      if (trip()) take(asPlace(place));
    },
  });
  openModal(dom.tripPlaceModal);
  input.focus();
}

/** Its number among the stops: where it is least out of the way. @param {string} dayId @param {import('../lib/tripDays.js').Place} place */
export function placeIn(dayId, place) {
  const { from, to, day } = readDays(trip()).find((reading) => reading.day.id === dayId);
  return stopIndexFor({ from, to, stops: day.stops }, place);
}

/** Puts a place into a day and selects it. @param {{ dayId: string, place: import('../lib/tripDays.js').Place }} stop */
function addStop({ dayId, place }) {
  const stop = { id: crypto.randomUUID(), ...place };
  const operation = insertStop(trip(), { dayId, stop, index: placeIn(dayId, place) });
  if (applyChange(operation, { label: t('trip.did.stopAdded') })) {
    selectInTrip({ dayId, stopId: stop.id });
  }
}

/** Asks for one more stop of this day. @param {string} dayId */
export function addStopTo(dayId) {
  const day = t('trip.day', { number: dayNumbers(trip()).get(dayId) });
  askForPlace({
    title: `${day}: ${t('trip.addStop')}`,
    onPick: (place) => addStop({ dayId, place }),
  });
}

export function changeStart() {
  askForPlace({
    title: t('trip.changeStart'),
    onPick: (start) => applyChange(setStart(trip(), { start }), { label: t('trip.did.start') }),
  });
}

wireModalClose({
  modal: dom.tripPlaceModal,
  closeButton: dom.closeTripPlaceButton,
  onClose: close,
});
