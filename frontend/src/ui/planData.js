import { planKey } from '../lib/plans.js';
import { state } from './state.js';
import { fetchPlans } from './plannerRequests.js';
import { pendingKeys } from './undoableAction.js';
import { announce, PLANS_CHANGED } from './events.js';

// Counts the rider's own changes: a list the server read before one of them misses it.
let changes = 0;

function replacePlans(plans) {
  state.plans = plans;
  announce(PLANS_CHANGED);
}

/** Shows the saved plans as the rider changed them, everywhere they are listed. */
export function showPlans(plans) {
  changes += 1;
  replacePlans(plans);
}

export async function loadPlans() {
  const changesBefore = changes;
  const { answer } = await fetchPlans();
  // Signed out meanwhile: the next person at this browser sees none of them.
  if (!state.user) return;
  if (answer && changes !== changesBefore) {
    await loadPlans();
    return;
  }
  state.plansLoadFailed = answer === undefined;
  state.plansLoaded ||= answer !== undefined;
  // A plan deleted within the Undo window is gone for the rider, whatever the server still says.
  const pending = pendingKeys();
  replacePlans((answer ?? state.plans).filter(({ id }) => !pending.has(planKey(id))));
}
