// The plan on screen as one more day of a trip, or as the first of a new one.
import { tripOf } from '../lib/tripDrafts.js';
import { daysFromPlans, planAsLastDay } from '../lib/tripImport.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import { loadTripStore, whenCollectionsListed } from './collectionData.js';
import { loadStyles } from './styles.js';
import { toast } from './toast.js';
import { askChoice } from './tripChoice.js';
import { makeTrip, newId, showTrip, suggestedName } from './tripMaking.js';
import { tripWords } from './tripSentences.js';
import { applyChange } from './tripTalk.js';
import { holdTrip, trip } from './tripStore.js';

const t = i18n.t;

const NEW_TRIP = 'new';

function chooseTrip() {
  const trips = state.trips.map(({ id, name, dayCount }) => ({
    value: id,
    label: name,
    meta: t('collection.days', { count: dayCount }),
  }));
  return askChoice({
    title: t('trip.whichTrip'),
    choices: [...trips, { value: NEW_TRIP, label: t('trip.new') }],
  });
}

async function startTripWith({ plan, closePlanner }) {
  const { id, problem } = await makeTrip({
    key: JSON.stringify([
      'plan',
      plan.name,
      plan.stops,
      plan.motorwayKm,
      plan.curvy,
      plan.roundTrip,
    ]),
    make: () => {
      const read = daysFromPlans([plan], { newId });
      return tripOf(read, { id: newId(), name: suggestedName(read), newId });
    },
  });
  if (problem) toast(problem, { type: 'error' });
  if (!id || !state.planning) return;
  closePlanner();
  showTrip(id);
}

async function addToTrip(tripId, { plan, closePlanner }) {
  const { answer, problem } = await holdTrip(tripId);
  if (!state.planning) return;
  if (!answer) {
    toast(problem, { type: 'error' });
    return;
  }
  closePlanner();
  // From here on it is the open one, which is what a change is about.
  showTrip(tripId);
  const { operations, notices } = planAsLastDay(trip(), { plan, newId });
  const step = { label: t('trip.did.dayAdded'), group: `plan/${newId()}` };
  if (!operations.every((operation) => applyChange(operation, step))) return;
  const words = tripWords();
  const told = notices.map((notice) => words.notice(notice, trip()));
  toast([t('trip.dayAddedTo', { name: trip().name }), ...told].join(' '), { type: 'success' });
}

/** Asks which trip, and shows it with the new day. @param {{ plan: object, closePlanner: () => void }} offer */
export async function offerPlanAsDay(offer) {
  await Promise.all([
    whenCollectionsListed(),
    loadTripStore(),
    loadStyles('collection'),
    loadStyles('trip'),
  ]);
  const tripId = await chooseTrip();
  if (tripId === NEW_TRIP) await startTripWith(offer);
  else if (tripId) await addToTrip(tripId, offer);
}
