import { planContent } from '../lib/plans.js';
import { makeRoomForPlan } from './planRemoval.js';
import { createPlan, fetchPlan, updatePlan } from './plannerRequests.js';

// How a plan reaches the API although answers get lost. `change` is the `body` to store and `sent`,
// what was sent since the last answer: the API may have stored any of it.

export const CONFLICT = 409;

/** Saves over the version opened, or over one whose answer got lost, never over another device's. */
export async function changePlan({ id, updatedAt }, { body, sent }) {
  const change = await updatePlan(id, { plan: body, updatedAt });
  if (change.status !== CONFLICT) return change;
  // The newer version may be the rider's own, from a save whose answer got lost.
  const { answer: stored, ...failure } = await fetchPlan(id);
  if (!stored) return failure;
  if (!sent.includes(planContent(stored))) return change;
  return updatePlan(id, { plan: body, updatedAt: stored.updatedAt });
}

/** Stores a new plan once, however often it is tried. */
export async function addPlan(id, change) {
  await makeRoomForPlan();
  const creation = await createPlan({ ...change.body, id });
  if (creation.status !== CONFLICT) return creation;
  // An earlier try has stored it, and its answer got lost. Only as created is it that try's.
  const { answer: stored, ...failure } = await fetchPlan(id);
  return stored ? changePlan({ id, updatedAt: stored.createdAt }, change) : failure;
}
