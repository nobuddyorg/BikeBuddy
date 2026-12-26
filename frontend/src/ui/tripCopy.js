// What becomes a copy: the open trip, or a day of it as a saved plan or a file.
import { planFromDay } from '../lib/dayPlan.js';
import { gpxFileName } from '../lib/files.js';
import { cutText } from '../lib/format.js';
import { planBody, planContent, withPlan } from '../lib/plans.js';
import { copyTrip as copyOf } from '../lib/tripCopies.js';
import { dayNumbers } from '../lib/tripDays.js';
import { tripToGpx } from '../lib/tripGpx.js';
import { MAX_NAME_LENGTH } from '../lib/tripLimits.js';
import { dayNames } from '../lib/tripNames.js';
import * as i18n from './i18n.js';
import { showPlans } from './planData.js';
import { addPlan } from './planStoring.js';
import { saveFile } from './saveFile.js';
import { state } from './state.js';
import { toast } from './toast.js';
import { makeTrip, newId, showTrip } from './tripMaking.js';
import { hasPoints, loadRoutes } from './tripRouteLoading.js';
import { trip } from './tripStore.js';

const t = i18n.t;

const dayLabel = (number) => t('trip.day', { number });
const labelOf = (dayId) => dayLabel(dayNumbers(trip()).get(dayId));

let isCopying = false;

/**
 * Makes a trip of its own of the open one, with its lines but without its dates, and opens it.
 *
 * @param {string} tripId
 */
export async function copyTrip(tripId) {
  if (isCopying) return;
  isCopying = true;
  const original = trip();
  toast(t('trip.creating'));
  const name = cutText(t('trip.copyName', { name: original.name }), MAX_NAME_LENGTH);
  const { id, problem } = await makeTrip({
    key: JSON.stringify(['copy', tripId, original]),
    make: () => {
      const copy = copyOf(original, { id: newId(), name, newId });
      const lined = copy.days.filter(({ lineId, skipped }) => lineId && !skipped);
      return { trip: copy, lines: lined.map((day) => ({ dayId: day.id })) };
    },
  });
  isCopying = false;
  if (problem) toast(problem, { type: 'error' });
  // Gone on meanwhile, the rider finds it in the list.
  if (id && state.openCollectionId === tripId) showTrip(id);
}

/** The route of a day with its points, or why there is none. */
async function routeOf(dayId) {
  const tripId = state.openCollectionId;
  const { found, problem } = await loadRoutes([dayId], {
    isEnough: hasPoints,
    onProgress: () => {},
    isWanted: () => state.openCollectionId === tripId,
  });
  return { found, route: found.get(dayId), problem: problem || t('trip.noRoute') };
}

/** @param {string} dayId */
export async function downloadDay(dayId) {
  const { found, route, problem } = await routeOf(dayId);
  if (!route) {
    toast(problem, { type: 'error' });
    return;
  }
  const { gpx } = tripToGpx(trip(), { dayIds: [dayId], routes: found, dayLabel });
  const name = gpxFileName(`${trip().name} ${labelOf(dayId)}`);
  saveFile(new File([gpx], name, { type: 'application/gpx+xml' }));
}

/** @param {string} dayId */
export async function copyDayToPlans(dayId) {
  const { route, problem } = await routeOf(dayId);
  if (!route) {
    toast(problem, { type: 'error' });
    return;
  }
  const number = dayNumbers(trip()).get(dayId);
  const name = cutText(dayNames(trip()).get(dayId) || dayLabel(number), MAX_NAME_LENGTH);
  const plan = planFromDay(trip(), { dayId, name, route });
  const change = { body: planBody(plan), sent: [planContent(plan)] };
  const { answer, problem: refusal } = await addPlan(newId(), change);
  if (!state.user) return;
  if (!answer) {
    toast(refusal, { type: 'error' });
    return;
  }
  showPlans(withPlan(state.plans, answer));
  toast(t('trip.dayInPlans', { number }), { type: 'success' });
}
