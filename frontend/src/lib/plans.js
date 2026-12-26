// @ts-check

import { cutText } from './format.js';
import { positionKey } from './planner.js';
import { visibleTours } from './tours.js';

/** @typedef {import('./planner.js').Stop} Stop */
/** @typedef {{ name: string, stops: Stop[], motorwayKm: number, curvy: boolean, roundTrip: boolean }} Plan */
/** @typedef {{ id: string, name: string, updatedAt: string, distanceKm?: number, durationSeconds?: number }} PlanSummary */
/** @typedef {{ distanceKm: number, durationSeconds: number }} Route */

// The API's limit (functions/src/lib/validation.js); two place names together can pass it.
const MAX_NAME_LENGTH = 200;

/** The API refuses more (functions/src/lib/plan.js). */
export const MAX_PLANS = 100;

/** Names a pending delete, for pendingKeys. @param {string} planId */
export const planKey = (planId) => `plan:${planId}`;

// Only compared with each other, so a flat earth will do.
/** @param {Stop} start */
const squaredDistanceFrom = (start) => (/** @type {Stop} */ stop) => {
  const east = (stop.lon - start.lon) * Math.cos((start.lat * Math.PI) / 180);
  return east ** 2 + (stop.lat - start.lat) ** 2;
};

/** @param {Stop[]} stops the start first */
function farthestStop([start, ...others]) {
  const distance = squaredDistanceFrom(start);
  return others.reduce((far, stop) => (distance(stop) > distance(far) ? stop : far));
}

/**
 * What to call a plan: a round trip after its farthest stop, a ride after its two ends.
 *
 * @param {{ stops: Stop[], roundTrip: boolean }} plan
 * @returns {{ key: string, params: object }}
 */
export function suggestPlanName({ stops, roundTrip }) {
  if (stops.length < 2) return { key: 'planner.gpxName', params: {} };
  const start = stops[0].name;
  const destination = stops[stops.length - 1].name;
  const place = farthestStop(stops).name;
  if (roundTrip && place) return { key: 'planner.suggestedRoundTrip', params: { place } };
  if (!roundTrip && start && destination) {
    return { key: 'planner.suggestedName', params: { start, destination } };
  }
  return { key: 'planner.gpxName', params: {} };
}

/** @param {{ typed: string, suggested: string }} names */
export const planName = ({ typed, suggested }) =>
  typed.trim() || cutText(suggested, MAX_NAME_LENGTH).trim();

/** What the API stores: a plan saved while no route was found has none. @param {Plan & { route: Route | null }} plan */
export const planBody = ({ route, ...plan }) => (route ? { ...plan, route } : plan);

// Names of places that arrive late are no change of the rider's.
/** What two versions of a plan are compared by. @param {Plan} plan */
export const planContent = ({ name, stops, motorwayKm, curvy, roundTrip }) =>
  JSON.stringify([name, stops.map(positionKey), motorwayKm, curvy, roundTrip]);

/** @param {Plan} plan @param {Plan | null} saved as opened or last saved, null for a new plan */
export function hasUnsavedChanges(plan, saved) {
  if (plan.stops.length < 2) return false;
  return saved === null || planContent(plan) !== planContent(saved);
}

/** @param {{ id: string, name: string, updatedAt: string, route?: Route | null }} plan @returns {PlanSummary} */
export const planSummary = ({ id, name, updatedAt, route }) => ({
  id,
  name,
  updatedAt,
  ...(route && { distanceKm: route.distanceKm, durationSeconds: route.durationSeconds }),
});

/** @param {PlanSummary[]} plans @param {string} planId */
export const withoutPlan = (plans, planId) => plans.filter(({ id }) => id !== planId);

/** Adds or replaces it, newest first as the API lists them. @param {PlanSummary[]} plans @param {PlanSummary} plan */
export const withPlan = (plans, plan) =>
  [...withoutPlan(plans, plan.id), plan].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

/**
 * The plans a search leaves, in the chosen order, as with tours; a plan's date is its last change.
 *
 * @param {{ plans: PlanSummary[], sort: string, search: string, locale: string }} view
 * @returns {PlanSummary[]}
 */
export const visiblePlans = ({ plans, ...view }) =>
  visibleTours({
    ...view,
    tours: plans.map((plan) => ({
      plan,
      name: plan.name,
      createdAt: plan.updatedAt,
      distance: plan.distanceKm,
    })),
  }).map(({ plan }) => plan);
