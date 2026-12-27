// A ride that was just stored: it opens by itself only for a rider who waits for it.
import * as i18n from './i18n.js';
import { toursPage } from './dom.js';
import { currentOpenModal } from './modal.js';
import { openLayers } from './router.js';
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

/** Unless the rider has gone on to the planner or a dialog. @param {string} tourId */
export async function openNewRide(tourId) {
  await loadTours();
  if (!state.planning && !currentOpenModal()) await selectTour(tourId);
}

// Another place, ride or collection, a selection; beside the rail a search is no layer.
const hasGoneOn = () => openLayers().length > 0 || toursPage.classList.contains('searching');

/** Of a planned route, whose planner or card has closed by now. @param {string} tourId */
export async function openRiddenPlan(tourId) {
  if (hasGoneOn()) await listNewRides();
  else await openNewRide(tourId);
}
