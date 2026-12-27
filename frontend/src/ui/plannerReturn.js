// Where the rider is once the planner has closed: at the plan's card, at its row, or where new plans begin.
import { focusTourRow } from './listFocus.js';
import { isMapShown, isMobileLayout } from './map.js';
import { focusNew } from './places.js';
import { whenHistorySettled } from './router.js';
import { redrawSelectedToursInPlace } from './routes.js';
import { state } from './state.js';

/** Beside its list a stored plan has a card, unless the ticked ones have the map. */
const hasCard = (planId) =>
  !isMobileLayout() &&
  state.place !== 'collections' &&
  !state.openCollectionId &&
  state.selectedPlanIds.size === 0 &&
  state.plans.some(({ id }) => id === planId);

// A save moves a plan up the list, while a phone's page goes back to where it stood, but only later.
async function focusPlanRow(planId) {
  focusTourRow(planId);
  await whenHistorySettled();
  requestAnimationFrame(() => document.activeElement.scrollIntoView({ block: 'nearest' }));
}

/**
 * @param {string} planId of the saved plan that was open, '' for none
 * @param {{ showPlan: (planId: string) => unknown, showTours: () => unknown }} lists
 */
export function returnToLists(planId, { showPlan, showTours }) {
  if (hasCard(planId)) {
    // The camera stays at the plan, which the card shows.
    redrawSelectedToursInPlace();
    showPlan(planId);
    return;
  }
  if (planId) focusPlanRow(planId);
  else focusNew();
  // The phone's map is off-screen again and loads its routes when it opens (#580).
  if (isMapShown()) showTours();
}
