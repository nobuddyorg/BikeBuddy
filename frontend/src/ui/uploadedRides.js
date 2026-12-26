// After an upload: whether the new rides belong to a trip. One tap opens it, and puts a single ride into
// its day.
import { dayDates, dayNumbers } from '../lib/tripDays.js';
import { isInReach, matchTours } from '../lib/tourMatching.js';
import * as i18n from './i18n.js';
import { loadTripStore } from './collectionData.js';
import { openCollection } from './collectionList.js';
import { askForLines, freeTours, riddenTour } from './riddenTours.js';
import { state } from './state.js';
import { toast } from './toast.js';

const t = i18n.t;

// Long enough to read which ride and which day, beside the ride that has just opened.
const OFFER_MS = 15_000;

async function openWithRide(tripId, { dayId, tourId }) {
  await openCollection(tripId, { dayId });
  const [{ trip }, { addToDay }] = await Promise.all([
    import('./tripStore.js'),
    import('./matchTours.js'),
  ]);
  if (trip()?.id === tripId) addToDay({ dayId, tourIds: [tourId] });
}

async function offerOne(trip, match) {
  const { roadWords } = await import('./tripSentences.js');
  const { name } = state.tours.find(({ id }) => id === match.tourId);
  const number = dayNumbers(trip).get(match.dayId);
  const { text, action } = roadWords().match({ kind: match.kind, name, number });
  toast(`${trip.name}: ${text}`, {
    durationMs: OFFER_MS,
    action: { label: action, onClick: () => openWithRide(trip.id, match) },
  });
}

const offerSeveral = ({ id, name }) =>
  toast(t('rides.several', { name }), {
    durationMs: OFFER_MS,
    action: { label: t('rides.openTrip'), onClick: () => openCollection(id) },
  });

async function offerTo({ id }, tours) {
  const { holdTrip } = await loadTripStore();
  const { answer } = await holdTrip(id);
  // Signed out, or the trip is gone.
  if (!answer || !state.user) return;
  const trip = answer.queue.status().document;
  const matches = matchTours({
    trip,
    dates: dayDates(trip),
    routes: answer.routes.routesOf(trip),
    tours: tours.map(riddenTour),
  });
  if (matches.length === 1) await offerOne(trip, matches[0]);
  else if (matches.length > 1) offerSeveral(trip);
}

/** @param {string[]} tourIds of the rides that were just stored, and are in the list by now */
export async function offerUploaded(tourIds) {
  const tours = freeTours().filter(({ id }) => tourIds.includes(id));
  const trips = state.trips.filter((trip) => tours.some((tour) => isInReach(trip, tour)));
  if (trips.length === 0) return;
  await askForLines(tours);
  for (const trip of trips) await offerTo(trip, tours);
}
