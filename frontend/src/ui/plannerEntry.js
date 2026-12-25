// The way into the planner from outside, which loads it if it has to (screens.js).
import * as i18n from './i18n.js';
import { planRouteButton } from './dom.js';
import { hasKeptDraft, keepDraft } from './keptDraft.js';
import { noteWhereabouts } from './router.js';
import { lazily } from './screens.js';
import { state } from './state.js';
import { toast } from './toast.js';

const loadPlanner = lazily(() => import('./planner.js'));

// Until the rider first enters it there is no plan to ask about, to keep or to drop.
let planner;

/** Runs `action` once the planner is there, unless the rider signed out meanwhile. */
async function withPlanner(action) {
  const loaded = await loadPlanner();
  if (!state.user) return;
  if (!planner) {
    planner = loaded;
    // Before any other plan could take the place of one that is still kept.
    planner.resumeKeptDraft();
  }
  await action();
}

/** Ahead of the first tap. A plan still kept waits for that tap: loaded without it, the planner drops it. */
export async function preloadPlanner() {
  if (!hasKeptDraft()) await loadPlanner();
}

/** Opens a saved plan, unless the rider goes elsewhere before it is there. @param {string} planId */
export function openPlan(planId) {
  const wentElsewhere = noteWhereabouts();
  return withPlanner(() => planner.openPlan(planId, { wentElsewhere }));
}

/** Brings back the plan that was unsaved when the page was left or its rider's session ended. */
export async function resumeKeptDraft() {
  if (!hasKeptDraft()) return;
  if (planner) {
    planner.resumeKeptDraft();
    return;
  }
  try {
    await withPlanner(() => {});
  } catch (error) {
    // The tours are still to be loaded, and the plan waits for the next try.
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
export async function mayDropPlan() {
  // One that is kept but not on screen yet would go without the question.
  if (!planner) await resumeKeptDraft();
  return planner ? planner.mayDropPlan() : true;
}

/** The stored plan is going away. @param {string} planId */
export const detachPlan = (planId) => planner?.detachPlan(planId);

export const escapePlanner = () => planner?.escapePlanner();

export function setupPlannerEntry() {
  planRouteButton.addEventListener('click', () => withPlanner(() => planner.openPlanner()));
}
