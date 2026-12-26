import { isDeleted } from '../lib/tours.js';
import { parseErrorMessage } from '../lib/upload.js';
import * as i18n from './i18n.js';
import { apiRequest } from './api.js';

const t = i18n.t;

// A round trip asks the routing server about six times, each answered within ten seconds or not at all.
const ROUTE_LIMIT_MS = 60_000;

// `problem` is ready to show; `status` tells which one it was.
async function ask(path, options) {
  const { response, networkError } = await apiRequest(path, options);
  if (networkError) return { problem: t('errors.network') };
  try {
    if (response.ok) return { answer: await response.json() };
    const message = parseErrorMessage(await response.text(), t('errors.unexpected'));
    return { status: response.status, problem: i18n.tApi(message) };
  } catch (error) {
    console.error(error); // broken off, or no JSON
    return { problem: t('errors.network') };
  }
}

const send = (path, { method, body, signal }) =>
  ask(path, {
    method,
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

/** Ends in any case: until it does, the plan can neither be saved nor be calculated anew. */
export async function requestRoute(wish) {
  const limit = new AbortController();
  const timer = setTimeout(() => limit.abort(), ROUTE_LIMIT_MS);
  const answer = await send('/api/v1/routes/plan', {
    method: 'POST',
    body: wish,
    signal: limit.signal,
  });
  clearTimeout(timer);
  return answer;
}

/** @param {{ text: string, near: object } | { at: object, stays?: true }} lookup a search, or a position to name or to find hotels near */
export const lookUpPlaces = (lookup) =>
  send('/api/v1/places/lookup', {
    method: 'POST',
    body: { ...lookup, language: i18n.getLocale() },
  });

export const fetchPlans = () => ask('/api/v1/plans');

export const fetchPlan = (planId) => ask(`/api/v1/plans/${planId}`);

/** With the id it is to have: the API answers 409 to one it has already stored. */
export const createPlan = (plan) => send('/api/v1/plans', { method: 'POST', body: plan });

/** `updatedAt` as the plan was opened: the API refuses a save over a newer one. */
export const updatePlan = (planId, { plan, updatedAt }) =>
  send(`/api/v1/plans/${planId}`, { method: 'PUT', body: { ...plan, updatedAt } });

/** keepalive lets the request outlive a closing page. */
export async function deletePlan(planId) {
  const { response } = await apiRequest(`/api/v1/plans/${planId}`, {
    method: 'DELETE',
    keepalive: true,
  });
  return response !== undefined && isDeleted(response);
}
