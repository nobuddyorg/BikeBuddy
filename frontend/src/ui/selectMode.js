import { state } from './state.js';
import { renderAllRoutes, renderSelectedToursRoutes } from './routes.js';
import { listStatus } from './dom.js';
import { announce, PLANS_CHANGED, TOURS_CHANGED } from './events.js';

const LIST_CHANGED = { planned: PLANS_CHANGED, done: TOURS_CHANGED };

const announceShownList = () => announce(LIST_CHANGED[state.sidebarTab]);

/** Select mode belongs to the tab it was entered in. */
export const isSelecting = (tab) => state.selectMode && state.sidebarTab === tab;

function toggle(ids, id) {
  if (!ids.delete(id)) ids.add(id);
}

export async function toggleTourSelection(tourId) {
  toggle(state.selectedIds, tourId);
  announce(TOURS_CHANGED);
  await renderSelectedToursRoutes();
}

export function togglePlanSelection(planId) {
  toggle(state.selectedPlanIds, planId);
  announce(PLANS_CHANGED);
}

export function enterSelectMode() {
  state.selectMode = true;
  announceShownList();
}

export function clearSelection() {
  state.selectMode = false;
  state.selectedIds.clear();
  state.selectedPlanIds.clear();
  listStatus.textContent = '';
}

export async function exitSelectMode() {
  clearSelection();
  announceShownList();
  // Only checked tours are drawn alone; plans are not on the map.
  if (state.sidebarTab === 'done') await renderAllRoutes();
}
