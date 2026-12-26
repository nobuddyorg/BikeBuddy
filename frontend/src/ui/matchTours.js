// Offers the rides of the rider to the days of an open trip. The rider confirms each, never the app.
import { addTours } from '../lib/tripChanges.js';
import { dayNumbers } from '../lib/tripDays.js';
import { isInReach, matchTours } from '../lib/tourMatching.js';
import * as i18n from './i18n.js';
import { hideElement, setVisible } from './dom.js';
import { announce, TRIP_CHANGED } from './events.js';
import { showItems } from './keyedList.js';
import { askForLines, freeTours, riddenTour } from './riddenTours.js';
import * as dom from './ridesDom.js';
import { state } from './state.js';
import { tripTitle } from './tripDom.js';
import { createGroup, createParagraph, createTextAction } from './tripElements.js';
import { showUndoNotice } from './tripNotice.js';
import { roadWords } from './tripSentences.js';
import { trip } from './tripStore.js';
import { applyChange, applyTogether } from './tripTalk.js';

const t = i18n.t;

/** One answered, the next one takes its place: a long list would push the days out of sight. */
const MOST_SHOWN = 2;

/** What the rider does not want to be asked about again, until the page is closed. */
const dismissed = new Set();
const offerKey = (tourId) => `${state.openCollectionId} ${tourId}`;

const isSame = (one, other) =>
  one.length === other.length && one.every((part, index) => part === other[index]);

let answered = { question: [], matches: [] };

/** Matched only when something of it is new, as each drawing asks. @returns {import('../lib/tourMatching.js').Match[]} */
function matchesOf({ trip: open, dates, routes }, tours) {
  const question = [
    open,
    ...[...routes.values()].map(({ route }) => route),
    ...tours.flatMap((tour) => [tour, tour.createdAt, tour.heatmapData]),
  ];
  if (!isSame(question, answered.question)) {
    const matches = matchTours({ trip: open, dates, routes, tours: tours.map(riddenTour) });
    answered = { question, matches };
  }
  return answered.matches;
}

const toursInReach = ({ startDate, days }) =>
  freeTours().filter(
    (tour) =>
      isInReach({ startDate, dayCount: days.length }, tour) && !dismissed.has(offerKey(tour.id)),
  );

const labelFor = (dayId) => t('trip.did.rideAdded', { number: dayNumbers(trip()).get(dayId) });

/** Puts rides into a day of the open trip, with the way back. @param {{ dayId: string, tourIds: string[] }} addition */
export function addToDay({ dayId, tourIds }) {
  const label = labelFor(dayId);
  if (applyChange(addTours(trip(), { dayId, tourIds }), { label })) {
    showUndoNotice(label, { label });
  }
}

/** The rides on offer, as they were drawn last. */
let offered = [];

function addAllThatFit() {
  const byDay = Map.groupBy(
    offered.filter(({ kind }) => kind === 'fits'),
    ({ dayId }) => dayId,
  );
  const operations = [...byDay].map(([dayId, matches]) =>
    addTours(trip(), { dayId, tourIds: matches.map(({ tourId }) => tourId) }),
  );
  const label = t('rides.allAdded');
  if (applyTogether(operations, { label, group: 'rides' })) showUndoNotice(label, { label });
}

const ACTIONS = {
  'add-ride': ({ dayId, tourId }) => addToDay({ dayId, tourIds: [tourId] }),
  'dismiss-ride'({ tourId }) {
    dismissed.add(offerKey(tourId));
    announce(TRIP_CHANGED);
  },
};

function createOffer({ dayId, tourId, text, action }) {
  const ids = { dayId, tourId };
  const offer = document.createElement('li');
  offer.className = 'ride-offer';
  offer.dataset.testid = 'ride-offer';
  const dismiss = createTextAction({ action: 'dismiss-ride', ids, label: t('rides.dismiss') });
  dismiss.classList.replace('btn-secondary', 'btn-ghost');
  offer.append(
    createParagraph({ className: 'ride-offer-text', text }),
    createGroup({ className: 'ride-offer-actions' }, [
      createTextAction({ action: 'add-ride', ids, label: action }),
      dismiss,
    ]),
  );
  return offer;
}

function offerItem({ dayId, tourId, kind }, { numbers }) {
  const { name } = state.tours.find(({ id }) => id === tourId);
  const words = roadWords().match({ kind, name, number: numbers.get(dayId) });
  const look = { dayId, tourId, ...words };
  return { key: tourId, look, create: () => createOffer(look) };
}

/** The button that was pressed goes with its offer: the next one, or the trip, has the focus then. */
function keepFocus(draw) {
  const hadFocus = dom.rideOffers.contains(document.activeElement);
  draw();
  if (!hadFocus || dom.rideOffers.contains(document.activeElement)) return;
  (dom.rideOfferList.querySelector('button') ?? tripTitle).focus({ preventScroll: true });
}

/** Called on each drawing of the open trip. @param {import('./tripKnown.js').Known} known */
export async function offerRides(known) {
  const tours = toursInReach(known.trip);
  offered = matchesOf(known, tours);
  keepFocus(() => {
    showItems(
      dom.rideOfferList,
      offered.slice(0, MOST_SHOWN).map((match) => offerItem(match, known)),
    );
    const fitting = offered.filter(({ kind }) => kind === 'fits').length;
    dom.addAllRidesButton.textContent = t('rides.addAll', { number: fitting });
    setVisible(dom.addAllRidesButton, fitting > 1);
    setVisible(dom.rideOffers, offered.length > 0);
  });
  if (await askForLines(tours)) announce(TRIP_CHANGED);
}

/** For the panel that closes. */
export function leaveRides() {
  offered = [];
  answered = { question: [], matches: [] };
  hideElement(dom.rideOffers);
}

dom.rideOfferList.addEventListener('click', ({ target }) => {
  const button = target.closest('[data-action]');
  if (button) ACTIONS[button.dataset.action](button.dataset);
});
dom.addAllRidesButton.addEventListener('click', addAllThatFit);
