import { isDeleted } from '../lib/tours.js';
import { parseErrorMessage } from '../lib/upload.js';
import * as i18n from './i18n.js';
import { apiRequest } from './api.js';

const t = i18n.t;

async function readAnswer(response) {
  try {
    return { answer: await response.json() };
  } catch (error) {
    console.error(error);
    return { problem: t('errors.network') };
  }
}

// `problem` is ready to show; `status` tells which one it was.
async function ask(path, options) {
  const { response, networkError } = await apiRequest(path, options);
  if (networkError) return { problem: t('errors.network') };
  if (response.ok) return readAnswer(response);
  return {
    status: response.status,
    problem: i18n.tApi(parseErrorMessage(await response.text(), t('errors.unexpected'))),
  };
}

const send = (path, { method, body }) =>
  ask(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

export const requestRoute = (wish) => send('/api/v1/routes/plan', { method: 'POST', body: wish });

/** @param {{ text: string, near: object } | { at: object }} lookup a search, or a position to name */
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
