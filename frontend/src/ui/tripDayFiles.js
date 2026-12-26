// What a day needs the points of its line for: a GPX file, a plan of its own, and stops along it. The trip
// comes without them, so they are asked for first.
import { dayAsPlan } from '../lib/dayAsPlan.js';
import { stopsAlong } from '../lib/dayPlaces.js';
import { gpxFileName } from '../lib/files.js';
import { cutText } from '../lib/format.js';
import { planContent, withPlan } from '../lib/plans.js';
import { makeMovable } from '../lib/tripBlocks.js';
import { dayNumbers } from '../lib/tripDays.js';
import { tripToGpx } from '../lib/tripGpx.js';
import { MAX_NAME_LENGTH } from '../lib/tripLimits.js';
import { dayNames } from '../lib/tripNames.js';
import * as i18n from './i18n.js';
import { showPlans } from './planData.js';
import { addPlan } from './planStoring.js';
import { saveFile } from './saveFile.js';
import { state } from './state.js';
import { learnRoute, routes, trip } from './tripStore.js';
import { requestDayRoute } from './tripRequests.js';
import { applyChange } from './tripTalk.js';
import { toast } from './toast.js';

const t = i18n.t;

const labelOf = (number) => t('trip.day', { number });

/** @returns {Promise<any>} its route with the points; undefined after the rider was told why not, or has left */
async function wholeRoute(dayId) {
  const known = routes().get(dayId)?.route;
  if (known?.points) return known;
  const tripId = state.openCollectionId;
  const { answer, problem } = await requestDayRoute(tripId, { dayId });
  if (answer) learnRoute(tripId, answer);
  else toast(problem || t('trip.noRoute'), { type: 'error' });
  return state.openCollectionId === tripId ? answer : undefined;
}

/** @param {string} dayId */
export async function downloadDay(dayId) {
  const route = await wholeRoute(dayId);
  if (!route) return;
  const { gpx } = tripToGpx(trip(), {
    dayIds: [dayId],
    routes: new Map([[dayId, route]]),
    dayLabel: labelOf,
  });
  const number = dayNumbers(trip()).get(dayId);
  const name = [trip().name, labelOf(number)].join(' ');
  saveFile(new File([gpx], gpxFileName(name), { type: 'application/gpx+xml' }));
}

/** @param {string} dayId */
export async function copyDayToPlans(dayId) {
  const route = await wholeRoute(dayId);
  if (!route) return;
  const number = dayNumbers(trip()).get(dayId);
  const name = cutText(dayNames(trip()).get(dayId) || labelOf(number), MAX_NAME_LENGTH);
  const body = dayAsPlan(trip(), { dayId, name, route });
  const { answer, problem } = await addPlan(crypto.randomUUID(), {
    body,
    sent: [planContent(body)],
  });
  if (!answer) {
    toast(problem || t('errors.unexpected'), { type: 'error' });
    return;
  }
  // Signed out meanwhile: the next person at this browser sees none of it.
  if (!state.user) return;
  showPlans(withPlan(state.plans, answer));
  toast(t('trip.dayInPlans', { number }), { type: 'success' });
}

/** @param {string} dayId with an exact line */
export async function makeDayMovable(dayId) {
  const route = await wholeRoute(dayId);
  if (!route) return;
  const stops = stopsAlong(route.points, () => crypto.randomUUID());
  applyChange(makeMovable(trip(), { dayId, stops }), { label: t('trip.did.madeMovable') });
}
