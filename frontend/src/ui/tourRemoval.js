import * as i18n from './i18n.js';
import { deletionFailureMessage, isDeleted, removeToursById, tourKey } from '../lib/tours.js';
import { runWithConcurrency } from '../lib/concurrency.js';
import { state } from './state.js';
import { apiFetch } from './api.js';
import { toast } from './toast.js';
import { redrawAllRoutesInPlace } from './routes.js';
import { closeDetailPanel } from './tourPanel.js';
import { confirmDialog } from './confirm.js';
import { scheduleUndoable } from './undoableAction.js';
import { clearSelection, isSelecting } from './selectMode.js';
import { announce, TOURS_CHANGED } from './events.js';
import { tourList } from './dom.js';
import { focusRowAt, focusTourRow, rowIndex } from './listFocus.js';

const t = i18n.t;

const DELETE_CONCURRENCY = 3;

// The camera stays put: a rider tidying up one region is not thrown back to the overview.
function showTours() {
  announce(TOURS_CHANGED);
  return redrawAllRoutesInPlace();
}

// Signed out meanwhile: the next person at this browser sees none of them.
async function putBack(tours) {
  if (!state.user) return;
  state.tours.push(...tours);
  await showTours();
}

// keepalive lets the request outlive a closing page; a 404 means another tab deleted it first.
async function deleteTourOnServer(tour) {
  const response = await apiFetch(`/api/v1/tours/${tour.id}`, {
    method: 'DELETE',
    keepalive: true,
  });
  if (!isDeleted(response)) {
    throw new Error(`DELETE /api/v1/tours/${tour.id} answered ${response.status}`);
  }
}

/** The open trip would go on counting them; the API leaves them out of the others by itself. */
async function takeOffTheirDays(tours) {
  if (!state.openCollectionId || tours.length === 0) return;
  try {
    const { removeFromDays } = await import('./deletedRides.js');
    removeFromDays(tours.map(({ id }) => id));
  } catch (error) {
    // The ride is deleted all the same, and what failed to be deleted has to be put back.
    console.warn(error);
  }
}

async function deleteOnServer(tours) {
  const outcomes = await runWithConcurrency({
    items: tours,
    limit: DELETE_CONCURRENCY,
    worker: deleteTourOnServer,
  });
  const failures = outcomes.filter((outcome) => outcome.status === 'rejected');
  const failed = failures.map((failure) => failure.item);
  await takeOffTheirDays(tours.filter((tour) => !failed.includes(tour)));
  if (failures.length === 0) return;
  failures.forEach((failure) => console.error(failure.reason));
  await putBack(failed);
  const message = deletionFailureMessage({
    succeededCount: tours.length - failures.length,
    totalCount: tours.length,
  });
  toast(t(message.key, message.params), { type: 'error' });
}

// The tour objects themselves, so Undo restores them without a re-fetch.
function scheduleTourRemoval(tours) {
  const ids = tours.map((tour) => tour.id);
  const index = rowIndex(tourList, ids);
  state.tours = removeToursById(state.tours, ids);
  if (ids.includes(state.selectedTourId)) closeDetailPanel();
  if (isSelecting('done')) clearSelection();
  showTours();
  // What had the focus is gone now (#771).
  focusRowAt(tourList, Math.max(index, 0));

  scheduleUndoable({
    keys: ids.map(tourKey),
    message: t('toast.toursDeleted', { count: ids.length }),
    commit: () => deleteOnServer(tours),
    revert: () => {
      putBack(tours);
      focusTourRow(tours[0].id);
    },
  });
}

export function deleteTourById(tourId) {
  const tour = state.tours.find(({ id }) => id === tourId);
  if (tour) scheduleTourRemoval([tour]);
}

export const deleteSelectedTour = () => deleteTourById(state.selectedTourId);

/** One goes at once, as its row does; several are named first. */
export async function deleteSelectedTours() {
  const tours = state.tours.filter(({ id }) => state.selectedIds.has(id));
  const isMeant =
    tours.length === 1 ||
    (await confirmDialog({
      title: t('confirm.deleteToursCount', { count: tours.length }),
      names: tours.map(({ name }) => name || '–'),
      confirmLabel: t('common.delete'),
    }));
  if (isMeant) scheduleTourRemoval(tours);
}
