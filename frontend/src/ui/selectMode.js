import { idsBetween } from '../lib/sidebarView.js';
import { state } from './state.js';
import { isMapShown, isMobileLayout, listFollowsMap } from './map.js';
import {
  redrawAllRoutesInPlace,
  redrawSelectedToursInPlace,
  renderAllRoutes,
  renderSelectedToursRoutes,
} from './routes.js';
import { listStatus, planList, selectionBar, selectModeButton, sidebar, tourList } from './dom.js';
import { shownIds } from './listFocus.js';
import { pushLayer, releaseLayer, whenHistorySettled } from './router.js';
import { announce, PLANS_CHANGED, TOURS_CHANGED } from './events.js';
import { lazily } from './screens.js';

const LISTS = {
  planned: { list: planList, changed: PLANS_CHANGED, tickedIds: state.selectedPlanIds },
  done: { list: tourList, changed: TOURS_CHANGED, tickedIds: state.selectedIds },
};
const shownList = () => LISTS[state.sidebarTab];
const announceShownList = () => announce(shownList().changed);

const NO_ROW = { id: '', search: '' };
/** Where a run of ticks begins, in the list as it was searched then. */
let lastClicked = NO_ROW;

const inPage = (element) => element.offsetParent !== null;

/** Select mode belongs to the tab it was entered in. */
export const isSelecting = (tab) => state.selectMode && state.sidebarTab === tab;

// Off-screen the map draws them when its place is opened, and is not loaded for a tick.
// Fitting it to a selection would change which tours a list that follows the map shows.
const showCheckedTours = () =>
  listFollowsMap() ? redrawSelectedToursInPlace() : renderSelectedToursRoutes();
const showEveryTour = () => (listFollowsMap() ? redrawAllRoutesInPlace() : renderAllRoutes());

const loadPlansMap = lazily(() => import('./selectedPlansMap.js'));

async function showTicks() {
  announceShownList();
  if (state.sidebarTab === 'done') {
    if (isMapShown()) await showCheckedTours();
  } else if (!isMobileLayout()) {
    const { showTickedPlans } = await loadPlansMap();
    await showTickedPlans();
  }
}

/** Ticks a row or takes its tick away; with `isRun` it ticks all from the row clicked last. */
export async function tickRow({ id, isRun = false }) {
  const { list, tickedIds } = shownList();
  const { search } = state;
  const from = lastClicked.search === search ? lastClicked.id : '';
  lastClicked = { id, search };
  if (isRun) idsBetween(shownIds(list), { from, to: id }).forEach((one) => tickedIds.add(one));
  else if (!tickedIds.delete(id)) tickedIds.add(id);
  await showTicks();
}

/** All rows that are shown. Answers whether there is a selection to tick them for. */
export function tickAllShown() {
  if (!inPage(selectionBar)) return false;
  const { list, tickedIds } = shownList();
  shownIds(list).forEach((id) => tickedIds.add(id));
  showTicks();
  return true;
}

export function enterSelectMode() {
  state.selectMode = true;
  pushLayer(exitSelectMode, { staysOnPage: true });
  announceShownList();
}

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
  lastClicked = NO_ROW;
  listStatus.textContent = '';
}

export async function exitSelectMode() {
  const hadFocus = selectionBar.contains(document.activeElement);
  clearSelection();
  announceShownList();
  // The bar is gone; the page stays where the rider scrolled it.
  if (hadFocus) selectModeButton.focus({ preventScroll: true });
  // After ticked plans selectedPlansMap.js does it.
  if (state.sidebarTab === 'done' && isMapShown()) await showEveryTour();
}
