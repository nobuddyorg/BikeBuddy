import { state } from './state.js';
import { isMapShown, listFollowsMap } from './map.js';
import {
  redrawAllRoutesInPlace,
  redrawSelectedToursInPlace,
  renderAllRoutes,
  renderSelectedToursRoutes,
} from './routes.js';
import { listStatus, selectionBar, selectModeButton, sidebar } from './dom.js';
import { pushLayer, releaseLayer, whenHistorySettled } from './router.js';
import { announce, PLANS_CHANGED, TOURS_CHANGED } from './events.js';

const LIST_CHANGED = { planned: PLANS_CHANGED, done: TOURS_CHANGED };

const announceShownList = () => announce(LIST_CHANGED[state.sidebarTab]);

/** Select mode belongs to the tab it was entered in. */
export const isSelecting = (tab) => state.selectMode && state.sidebarTab === tab;

function toggle(ids, id) {
  if (!ids.delete(id)) ids.add(id);
}

// Off-screen the map draws them when its place is opened, and is not loaded for a tick.
// Fitting it to a selection would change which tours a list that follows the map shows.
const showCheckedTours = () =>
  listFollowsMap() ? redrawSelectedToursInPlace() : renderSelectedToursRoutes();
const showEveryTour = () => (listFollowsMap() ? redrawAllRoutesInPlace() : renderAllRoutes());

export async function toggleTourSelection(tourId) {
  toggle(state.selectedIds, tourId);
  announce(TOURS_CHANGED);
  if (isMapShown()) await showCheckedTours();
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

const inPage = (row) => row.offsetParent !== null;

// Right after the page is told of it, a step back scrolls to where the page was when the selection began.
async function stayInPlace() {
  const rows = [...sidebar.querySelectorAll('.tour-item')]
    .filter(inPage)
    .map((row) => ({ row, top: row.getBoundingClientRect().top }))
    .filter(({ top }) => top > 0 && top < window.innerHeight);
  await whenHistorySettled();
  requestAnimationFrame(() => {
    // The others may be deleted, or another list or place shown.
    const kept = rows.find(({ row }) => inPage(row));
    if (kept) window.scrollBy(0, kept.row.getBoundingClientRect().top - kept.top);
  });
}

export function clearSelection() {
  releaseLayer(exitSelectMode);
  stayInPlace();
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
  if (state.sidebarTab === 'done' && isMapShown()) await showEveryTour();
}
