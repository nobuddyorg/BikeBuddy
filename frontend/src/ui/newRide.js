// A ride that was just stored: it opens by itself only for a rider who waits for it.
import * as i18n from './i18n.js';
import { toursPage } from './dom.js';
import { currentOpenModal } from './modal.js';
import { openLayers } from './router.js';
import { followRider } from './screens.js';
import { loadTours, refreshTours } from './sidebar.js';
import { state } from './state.js';
import { toast } from './toast.js';
import { selectTour } from './tourPanel.js';

/** The list has it, and whatever is open stays. */
export async function listNewRides() {
  try {
    await refreshTours();
  } catch {
    toast(i18n.t('toast.toursLoadError'), { type: 'error' });
  }
}

// Beside the rail a search is no layer.
const isSearching = () => toursPage.classList.contains('searching');

/** Unless the rider has gone on, also while the list loads. @param {string} tourId */
export async function openNewRide(tourId) {
  const [hasLeft, wasSearching] = [followRider(), isSearching()];
  await loadTours();
  const isStillThere = !hasLeft() && (wasSearching || !isSearching());
  if (isStillThere && !state.planning && !currentOpenModal()) await selectTour(tourId);
}

// Another place, ride or collection, a selection.
const hasGoneOn = () => openLayers().length > 0 || isSearching();

/** Of a planned route, whose planner or card has closed by now. @param {string} tourId */
export async function openRiddenPlan(tourId) {
  if (hasGoneOn()) await listNewRides();
  else await openNewRide(tourId);
}
