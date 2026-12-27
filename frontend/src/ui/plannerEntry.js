// The way into the planner from outside, which loads it if it has to (screens.js).
import * as i18n from './i18n.js';
import { planRouteButtons } from './dom.js';
import { hasKeptDraft, keepDraft } from './keptDraft.js';
import { followRider, lazily, openOnTap } from './screens.js';
import { state } from './state.js';
import { toast } from './toast.js';

// From app.js: what shows a saved plan imports this module.
let showPlan;

const importPlanner = lazily(async () => {
  const screen = await import('./planner.js');
  return { ...screen, setup: () => screen.setup({ showPlan }) };
});

// Until it is loaded there is no plan to ask about, to keep or to drop.
let planner;

/** Loads it, and with it a kept plan that could not be brought back at first. */
export async function loadPlanner() {
  planner = await importPlanner();
  if (state.user && hasKeptDraft()) planner.holdKeptDraft();
  return planner;
}

/** Runs `action` once the planner is there, unless the rider has gone on meanwhile. */
function enterPlanner(action) {
  const hasGoneOn = followRider();
  return openOnTap({
    name: 'planner',
    load: loadPlanner,
    open: () => (hasGoneOn() ? undefined : action()),
  });
}

/** Opens a saved plan. @param {string} planId */
export const openPlan = (planId) => enterPlanner(() => planner.openPlan(planId));

/** Brings back the plan that was unsaved when the page was left or its rider's session ended. */
export async function resumeKeptDraft() {
  if (!hasKeptDraft()) return;
  try {
    planner = await importPlanner();
    if (state.user) planner.resumeKeptDraft();
  } catch (error) {
    // The tours are still to be loaded, and the plan waits until the planner can be.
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

/** Whether the planner holds changes to it that are not saved. @param {string} planId */
export const hasChangesTo = (planId) => planner?.hasChangesTo(planId) ?? false;

export const escapePlanner = () => planner?.escapePlanner();

/** @param {{ showPlan: (planId: string) => Promise<void> }} lists `showPlan` opens the card of a saved plan */
export function setupPlannerEntry(lists) {
  showPlan = lists.showPlan;
  for (const button of planRouteButtons) {
    button.addEventListener('click', () => enterPlanner(() => planner.openPlanner()));
  }
}
