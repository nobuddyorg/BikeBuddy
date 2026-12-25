// The way into the planner from outside, which loads it if it has to (screens.js).
import * as i18n from './i18n.js';
import { planRouteButton } from './dom.js';
import { hasKeptDraft, keepDraft } from './keptDraft.js';
import { lazily } from './screens.js';
import { state } from './state.js';
import { toast } from './toast.js';

export const loadPlanner = lazily(() => import('./planner.js'));

// Until the rider first enters it there is no plan to ask about, to keep or to drop.
let planner;

/** Runs `action` once the planner is there, unless the rider signed out meanwhile. */
async function withPlanner(action) {
  const loaded = await loadPlanner();
  if (!state.user) return;
  planner = loaded;
  await action();
}

/** Opens a saved plan. @param {string} planId */
export const openPlan = (planId) => withPlanner(() => planner.openPlan(planId));

/** Brings back the plan that was unsaved when the page was left or its rider's session ended. */
export async function resumeKeptDraft() {
  if (!hasKeptDraft()) return;
  try {
    await withPlanner(() => planner.resumeKeptDraft());
  } catch (error) {
    // The tours are still to be loaded, and the plan waits for the next load of the page.
    console.warn(error);
    toast(i18n.t('toast.unexpectedError'), { type: 'error' });
  }
}

export const keepUnsavedDraft = () => planner?.keepUnsavedDraft();

export const discardSavedPlan = () => planner?.discardSavedPlan();

/** For the next person at this browser, nothing of the plan stays. */
export function discardPlan() {
  keepDraft(null);
  planner?.forgetPlan();
}

/** Asks first if there are changes to lose. @returns {Promise<boolean>} */
export const mayDropPlan = async () => (planner ? planner.mayDropPlan() : true);

/** The stored plan is going away. @param {string} planId */
export const detachPlan = (planId) => planner?.detachPlan(planId);

export const escapePlanner = () => planner?.escapePlanner();

export function setupPlannerEntry() {
  planRouteButton.addEventListener('click', () => withPlanner(() => planner.openPlanner()));
}
