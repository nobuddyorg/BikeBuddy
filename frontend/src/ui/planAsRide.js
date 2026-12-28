// A saved plan becomes a ride, from the planner and from the card of the plan.
import { gpxFileName } from '../lib/files.js';
import { routeToGpx } from '../lib/planner.js';
import { withoutPlan } from '../lib/plans.js';
import * as i18n from './i18n.js';
import { confirmDialog } from './confirm.js';
import { showPlans } from './planData.js';
import { deletePlan } from './plannerRequests.js';
import { uploadGpx } from './rideUpload.js';
import { state } from './state.js';
import { toast } from './toast.js';

const t = i18n.t;

/** @typedef {{ id: string, name: string, updatedAt: string, route: { points: [number, number][] } | null,
 *   stops: import('../lib/planner.js').Stop[] }} Plan */

/** @param {Pick<Plan, 'name' | 'route' | 'stops'>} plan with a route */
export const planGpx = ({ name, route, stops }) =>
  new File([routeToGpx({ name, points: route.points, stops })], gpxFileName(name), {
    type: 'application/gpx+xml',
  });

/** @param {Plan} plan @returns {Promise<{ tour?: { id: string }, problem?: string }>} */
export async function uploadPlannedRoute(plan) {
  try {
    return { tour: await uploadGpx({ file: planGpx(plan), fields: { name: plan.name } }) };
  } catch (error) {
    return { problem: i18n.tApi(error.message) };
  }
}

/** A question, no Undo: that would have to delete the new tour, and leave both if it failed. @param {{ name: string }} plan */
export const askWhetherRidden = ({ name }) =>
  confirmDialog({
    title: t('planner.markDoneTitle'),
    message: t('planner.markDoneMessage', { name }),
    confirmLabel: t('planner.markDone'),
  });

/** Then it is for another ride. @param {Pick<Plan, 'id' | 'updatedAt'>} ridden */
export const isSavedSince = ({ id, updatedAt }) =>
  state.plans.some((plan) => plan.id === id && plan.updatedAt > updatedAt);

/** The ride goes where the plan was, before that is gone from its collections. */
async function replaceInCollections(ride) {
  if (!state.collections.some(({ planIds }) => planIds.includes(ride.planId))) return true;
  try {
    const riddenPlans = await import('./riddenPlans.js');
    return await riddenPlans.replaceInCollections(ride);
  } catch (error) {
    console.warn(error);
    return false;
  }
}

/**
 * The ride is stored by now, so a plan that stays behind is said and not tried again.
 *
 * @param {{ id: string }} ridden
 * @param {{ tourIds: string[], onGone?: () => void }} ride `onGone` comes before the lists lose the plan
 * @returns {Promise<boolean>} whether the plan is gone
 */
export async function replacePlan({ id }, { tourIds, onGone = () => {} }) {
  const isReplaced = await replaceInCollections({ planId: id, tourIds });
  const removed = isReplaced && (await deletePlan(id));
  if (removed) {
    onGone();
    showPlans(withoutPlan(state.plans, id));
  } else toast(t('toast.planNotRemoved'), { type: 'error' });
  return removed;
}
