// The dialog that asks for a place by its name: another stop, or another start of the trip.
import { stopIndexFor } from '../lib/dayPlaces.js';
import { placeFrom } from '../lib/placeArea.js';
import { insertStop, setStart } from '../lib/tripChanges.js';
import { dayNumbers, readDays } from '../lib/tripDays.js';
import * as i18n from './i18n.js';
import * as dom from './tripDom.js';
import { showFound } from './foundPins.js';
import { closeModal, openModal, wireModalClose } from './modal.js';
import { createPlaceField } from './placeField.js';
import { selectInTrip } from './tripSelection.js';
import { trip } from './tripStore.js';
import { applyChange } from './tripTalk.js';

const t = i18n.t;

let take = () => {};
let clearSearch = () => {};

/** With the search: a late answer would draw its pins on the map. */
function close() {
  closeModal(dom.tripPlaceModal);
  clearSearch();
}

/** @param {{ title: string, onPick: (place: import('../lib/tripDays.js').Place) => void }} question */
function askForPlace({ title, onPick }) {
  dom.tripPlaceTitle.textContent = title;
  take = onPick;
  const { input, clear } = createPlaceField({
    container: dom.tripPlaceSearch,
    label: t('planner.searchLabel'),
    onList: showFound,
    onPick: (place) => {
      close();
      if (trip()) take(placeFrom(place));
    },
  });
  clearSearch = clear;
  openModal(dom.tripPlaceModal, close);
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
