// What a day needs the points of its line for: a GPX file, a plan of its own, and stops along it. The trip
// comes without them, so they are asked for first.
import { planFromDay } from '../lib/dayPlan.js';
import { stopsAlong } from '../lib/dayPlaces.js';
import { gpxFileName } from '../lib/files.js';
import { cutText } from '../lib/format.js';
import { planBody, planContent, withPlan } from '../lib/plans.js';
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
import { toast } from './toast.js';
import { hasPoints, loadRoutesWithNotice } from './tripRouteLoading.js';
import { trip } from './tripStore.js';
import { applyChange } from './tripTalk.js';

const t = i18n.t;

const dayLabel = (number) => t('trip.day', { number });

/** @returns {Promise<any>} its route with the points; undefined after the rider was told why not, or has left */
export async function wholeRoute(dayId) {
  const tripId = state.openCollectionId;
  const isWanted = () => state.openCollectionId === tripId;
  const { found, problem } = await loadRoutesWithNotice([dayId], {
    isEnough: hasPoints,
    isWanted,
  });
  const route = found.get(dayId);
  if (!route && isWanted()) toast(problem || t('trip.noRoute'), { type: 'error' });
  return route;
}

/** @param {string} dayId */
export async function downloadDay(dayId) {
  const route = await wholeRoute(dayId);
  if (!route) return;
  const { gpx } = tripToGpx(trip(), {
    dayIds: [dayId],
    routes: new Map([[dayId, route]]),
    dayLabel,
  });
  const name = `${trip().name} ${dayLabel(dayNumbers(trip()).get(dayId))}`;
  saveFile(new File([gpx], gpxFileName(name), { type: 'application/gpx+xml' }));
}

/** @param {string} dayId */
export async function copyDayToPlans(dayId) {
  const route = await wholeRoute(dayId);
  if (!route) return;
  const number = dayNumbers(trip()).get(dayId);
  const name = cutText(dayNames(trip()).get(dayId) || dayLabel(number), MAX_NAME_LENGTH);
  const plan = planFromDay(trip(), { dayId, name, route });
  const { answer, problem } = await addPlan(crypto.randomUUID(), {
    body: planBody(plan),
    sent: [planContent(plan)],
  });
  // Signed out meanwhile: the next person at this browser sees none of it.
  if (!state.user) return;
  if (!answer) {
    toast(problem || t('errors.unexpected'), { type: 'error' });
    return;
  }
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
