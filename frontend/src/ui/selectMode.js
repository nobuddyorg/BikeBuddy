import { state } from './state.js';
import { listFollowsMap } from './map.js';
import {
  redrawAllRoutesInPlace,
  redrawSelectedToursInPlace,
  renderAllRoutes,
  renderSelectedToursRoutes,
} from './routes.js';
import { listStatus, selectionBar, selectModeButton } from './dom.js';
import { pushLayer, releaseLayer } from './router.js';
import { announce, PLANS_CHANGED, TOURS_CHANGED } from './events.js';

const LIST_CHANGED = { planned: PLANS_CHANGED, done: TOURS_CHANGED };

const announceShownList = () => announce(LIST_CHANGED[state.sidebarTab]);

/** Select mode belongs to the tab it was entered in. */
export const isSelecting = (tab) => state.selectMode && state.sidebarTab === tab;

function toggle(ids, id) {
  if (!ids.delete(id)) ids.add(id);
}

// Fitting the map to a selection would change which tours a list that follows the map shows.
const showCheckedTours = () =>
  listFollowsMap() ? redrawSelectedToursInPlace() : renderSelectedToursRoutes();
const showEveryTour = () => (listFollowsMap() ? redrawAllRoutesInPlace() : renderAllRoutes());

export async function toggleTourSelection(tourId) {
  toggle(state.selectedIds, tourId);
  announce(TOURS_CHANGED);
  await showCheckedTours();
}

export function togglePlanSelection(planId) {
  toggle(state.selectedPlanIds, planId);
  announce(PLANS_CHANGED);
}

export function enterSelectMode() {
  state.selectMode = true;
  pushLayer(exitSelectMode);
  announceShownList();
}

export function clearSelection() {
  releaseLayer(exitSelectMode);
  state.selectMode = false;
  state.selectedIds.clear();
  state.selectedPlanIds.clear();
  listStatus.textContent = '';
}

export async function exitSelectMode() {
  const hadFocus = selectionBar.contains(document.activeElement);
  clearSelection();
  announceShownList();
  // The bar is gone; the page stays where the rider scrolled it.
  if (hadFocus) selectModeButton.focus({ preventScroll: true });
  // Only checked tours are drawn alone; plans are not on the map.
  if (state.sidebarTab === 'done') await showEveryTour();
}
