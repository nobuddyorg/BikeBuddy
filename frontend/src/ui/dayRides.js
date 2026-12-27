// The rides of a day: in its opened card, chosen by hand, and opened over the trip.
import { formatDistance } from '../lib/format.js';
import { nearestInTime } from '../lib/tourMatching.js';
import { removeTours } from '../lib/tripChanges.js';
import { dayDates, dayNumbers } from '../lib/tripDays.js';
import * as i18n from './i18n.js';
import { createTextSpan, setVisible } from './dom.js';
import { announce, TOUR_CLOSED, TOURS_CHANGED, TRIP_CHANGED, whenAnnounced } from './events.js';
import { collapseMap } from './mapExpand.js';
import { addToDay } from './matchTours.js';
import { closeModal, openModal, wireModalClose } from './modal.js';
import { ridesOf } from './plannedVsRidden.js';
import { freeTours } from './riddenTours.js';
import { createRowText, fillList } from './riddenDom.js';
import * as dom from './ridesDom.js';
import { createRideSearch } from './rideSearch.js';
import { state } from './state.js';
import { selectTour } from './tourPanel.js';
import { tripPanel, tripTitle } from './tripDom.js';
import { createActionButton, createIconAction } from './tripElements.js';
import { clearTripMap } from './tripMap.js';
import { applyWithUndo } from './tripNotice.js';
import { trip } from './tripStore.js';

const t = i18n.t;

const kmOf = ({ distance }) => formatDistance(distance, i18n.intlLocale());

function createRide(tour, { dayId }) {
  const ids = { dayId, tourId: tour.id };
  const open = createActionButton({ action: 'open-ride', ids, className: 'trip-row-main' });
  open.append(createTextSpan('trip-stop-name', tour.name));
  open.append(' ', createTextSpan('day-ride-km', kmOf(tour)));
  const remove = createIconAction({
    action: 'remove-ride',
    ids,
    label: t('rides.removeAria', { name: tour.name }),
    icon: 'close',
  });
  const ride = document.createElement('li');
  ride.className = 'day-ride';
  ride.dataset.testid = 'day-ride';
  ride.append(open, remove);
  return ride;
}

/**
 * What the opened card of a day shows of its rides.
 *
 * @param {import('./tripKnown.js').Known} known @param {string} dayId
 * @returns {Parameters<typeof import('./keyedList.js').showItems>[1]}
 */
export function dayRides(known, dayId) {
  const tours = ridesOf(known, dayId);
  if (tours.length === 0) return [];
  return [
    {
      key: 'rides',
      look: tours.map((tour) => [tour.id, tour.name, kmOf(tour)]),
      create() {
        const list = document.createElement('ul');
        list.className = 'day-rides';
        list.setAttribute('aria-label', t('rides.title'));
        list.append(...tours.map((tour) => createRide(tour, { dayId })));
        return list;
      },
    },
  ];
}

/** Over the trip, which has its place and its map again once the ride is closed. */
let openedRideId = '';

export function openRide({ dataset: { tourId } }) {
  openedRideId = tourId;
  // The enlarged map hides the panel the ride opens in.
  collapseMap();
  selectTour(tourId);
}

export function removeRide({ dataset: { dayId, tourId } }) {
  applyWithUndo(removeTours(trip(), { tourIds: [tourId] }), {
    label: t('trip.did.rideRemoved', { number: dayNumbers(trip()).get(dayId) }),
  });
}

const closeChoice = () => closeModal(dom.dayRidesModal);

function createChoice(tour, dayId) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'row-btn ridden-choice';
  button.dataset.testid = 'day-ride-choice';
  button.append(createRowText(tour));
  button.addEventListener('click', () => {
    closeChoice();
    addToDay({ dayId, tourIds: [tour.id] });
  });
  return button;
}

let shown = { dayId: '', ridesFor: () => [] };

function renderChoices() {
  const word = dom.dayRideSearchInput.value;
  const tours = shown.ridesFor(word);
  const isSearched = word.trim() !== '';
  dom.dayRidesNone.textContent = isSearched
    ? t('search.nothing', { word: word.trim() })
    : t('rides.none');
  setVisible(dom.dayRidesNone, tours.length === 0);
  fillList(
    dom.dayRideList,
    tours.map((tour) => createChoice(tour, shown.dayId)),
  );
}

/** All rides that are in no trip, whatever their date says: the nearest first. @param {string} dayId */
export function chooseRide(dayId) {
  const tours = nearestInTime(freeTours(), dayDates(trip()).get(dayId));
  shown = { dayId, ridesFor: createRideSearch(tours) };
  dom.dayRideSearchInput.value = '';
  setVisible(dom.dayRideSearchInput, tours.length > 0);
  renderChoices();
  openModal(dom.dayRidesModal);
}

dom.dayRideSearchInput.addEventListener('input', renderChoices);
wireModalClose({
  modal: dom.dayRidesModal,
  closeButton: dom.closeDayRidesButton,
  onClose: closeChoice,
});

// Read anew, deleted, renamed, or one was opened, which has the map meanwhile.
whenAnnounced(TOURS_CHANGED, () => {
  if (!trip()) return;
  if (state.selectedTourId) clearTripMap();
  else announce(TRIP_CHANGED);
});
whenAnnounced(TOUR_CLOSED, () => {
  if (!trip()) return;
  announce(TRIP_CHANGED);
  if (tripPanel.contains(document.activeElement)) return;
  (tripPanel.querySelector(`[data-tour-id="${openedRideId}"]`) ?? tripTitle).focus();
});
