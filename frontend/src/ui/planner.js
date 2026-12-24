import {
  MAX_STOPS,
  addStop,
  removeStop,
  replaceStop,
  moveStopUp,
  canPreferCurves,
  stopLabel,
  stopPlace,
  nameStop,
} from '../lib/planner.js';
import { debounce } from '../lib/debounce.js';
import * as i18n from './i18n.js';
import * as dom from './dom.js';
import { state } from './state.js';
import { map, isMobileLayout, refreshMapSize } from './map.js';
import { clearRouteLayer, renderSelectedToursRoutes, toursAfterPlanning } from './routes.js';
import { clearPins } from './pins.js';
import { selectTour } from './tourPanel.js';
import { openLayers, pushLayer, releaseLayer } from './router.js';
import { currentOpenModal } from './modal.js';
import { drawStops, showPoints, drawPlannedRoute, clearPlannerMap, toStop } from './plannerMap.js';
import { focusStop, renderStopRows, showStopPlaces } from './plannerStops.js';
import { showFigures, showProblem } from './plannerResult.js';
import { fetchPlan, requestRoute } from './plannerRequests.js';
import {
  setupPlannerSearch,
  setSearchEnabled,
  clearSearch,
  focusAfterPick,
} from './plannerSearch.js';
import {
  setupPlannerSave,
  renderSaveControls,
  showSavedPlan,
  isSaved,
  isUnsaved,
  saveState,
} from './plannerSave.js';
import { loadPlans } from './planData.js';
import { keepDraft, takeDraft } from './keptDraft.js';
import { confirmDialog } from './confirm.js';
import { toast } from './toast.js';
import {
  plannerSettings,
  showSettings,
  resetSettings,
  setupPlannerSettings,
} from './plannerSettings.js';
import { createStopNaming } from './stopNames.js';

const t = i18n.t;

// Long enough to place or drag a few stops before the shared routing server is asked.
const PLAN_DELAY_MS = 600;

let stops = [];
let route = null;
// Counts every change to the wish: an answer to an older one is dropped.
let revision = 0;
let awaitingAnswer = false;
let calculating = false;
// The saved plan being fetched: the latest one tapped wins, until the rider goes on to something else.
let openingPlanId = '';
let showToursAgain = renderSelectedToursRoutes;

const isFull = () => stops.length === MAX_STOPS;
const curvesOffered = () => canPreferCurves(stops.length);
const draft = () => ({ stops, route, ...plannerSettings() });
const stopPoints = () => stops.map(({ lat, lon }) => [lat, lon]);
const labelOf = (index) =>
  stopLabel({ index, count: stops.length, roundTrip: plannerSettings().roundTrip });

function labelText(index) {
  const { key, params } = labelOf(index);
  return t(key, params);
}

function showRoute(planned) {
  route = planned;
  drawPlannedRoute(planned?.points ?? []);
  showFigures({ route, calculating });
  renderSaveControls();
}

// One request at a time: each costs the shared routing server several of its own.
const plan = debounce(async () => {
  if (awaitingAnswer || !calculating || !state.planning) return;
  const requested = revision;
  awaitingAnswer = true;
  const { curvy, motorwayKm, roundTrip } = plannerSettings();
  const { answer: planned = null, problem = '' } = await requestRoute({
    stops: stops.map(({ lat, lon }) => ({ lat, lon })),
    motorwayKm,
    curvy: curvesOffered() && curvy,
    roundTrip,
  });
  awaitingAnswer = false;
  if (revision !== requested) {
    plan();
    return;
  }
  calculating = false;
  showProblem(problem);
  showRoute(planned);
}, PLAN_DELAY_MS);

function wishChanged() {
  revision += 1;
  calculating = stops.length >= 2;
  showProblem('');
  showRoute(null);
  plan();
}

function renderStops() {
  renderStopRows({
    stops: stops.map((stop, index) => ({ stop, label: labelText(index) })),
    onMoveUp: (index) => changeStops(moveStopUp(stops, index)),
    onRemove: (index) => changeStops(removeStop(stops, index)),
  });
  drawStops(
    stops.map((stop, index) => ({ stop, label: labelOf(index) })),
    (index, stop) => changeStops(replaceStop(stops, { index, stop })),
  );
  dom.setVisible(dom.plannerFull, isFull());
  dom.plannerAddCentreButton.disabled = isFull();
  setSearchEnabled(!isFull());
  dom.setVisible(dom.plannerHint, stops.length < 2);
  dom.plannerCurvyInput.disabled = !curvesOffered();
  dom.setVisible(dom.plannerCurvyHint, !curvesOffered());
  dom.plannerCurvyInput.setAttribute(
    'aria-describedby',
    curvesOffered() ? '' : dom.plannerCurvyHint.id,
  );
}

function changeStops(changed) {
  if (changed === stops) return;
  stops = changed;
  dom.plannerStopStatus.textContent = '';
  renderStops();
  wishChanged();
  stopNaming.nameNext();
}

const stopNaming = createStopNaming({
  currentStops: () => (state.planning ? stops : []),
  onNamed: (named) => {
    stops = nameStop(stops, named);
    if (!state.planning) return;
    showStopPlaces(stops);
    renderSaveControls();
  },
});

// Only for a screen reader: the new row is out of its sight.
function announceStop(index) {
  const place = stopPlace(stops[index], i18n.intlLocale());
  const added = t('planner.stopAdded', { place, stop: labelText(index) });
  dom.plannerStopStatus.textContent = isFull() ? `${added} ${t('planner.full')}` : added;
}

function appendStop(stop) {
  if (isFull()) return;
  changeStops(addStop(stops, stop));
  announceStop(stops.length - 1);
}

const addStopAt = (position) => appendStop(toStop(position));
const addClickedStop = (event) => addStopAt(event.latlng);

function addMapCentre() {
  addStopAt(map.getCenter());
  // The tenth stop disables the button that had the focus.
  if (isFull()) focusStop(stops.length - 1);
}

function addPlace({ lat, lon, name }) {
  appendStop({ lat, lon, name });
  clearSearch();
  focusAfterPick();
  showPoints(stopPoints());
}

// A route from before is drawn as it was; only a missing one costs a request.
function renderPlan() {
  renderStops();
  stopNaming.nameNext();
  if (!route) {
    wishChanged();
    return;
  }
  calculating = false;
  showProblem('');
  showRoute(route);
}

function openPlanner() {
  if (state.planning) return;
  openingPlanId = '';
  showToursAgain = toursAfterPlanning();
  state.planning = true;
  clearRouteLayer();
  clearPins();
  dom.appLayout.classList.add('planning');
  dom.showElement(dom.plannerPanel);
  // Two quick taps are two stops, not a zoom.
  map.doubleClickZoom.disable();
  map.on('click', addClickedStop);
  refreshMapSize();
  renderPlan();
  pushLayer(closePlanner);
  dom.plannerTitle.focus();
}

function dropPlan() {
  revision += 1;
  stops = [];
  route = null;
  resetSettings();
  showSavedPlan(null);
}

function takePlan(plan, stored = plan) {
  revision += 1;
  stops = plan.stops;
  route = plan.route ?? null;
  showSettings(plan);
  showSavedPlan(plan, stored);
}

/** Asks first if there are changes to lose. */
export async function mayDropPlan() {
  if (!isUnsaved()) return true;
  return confirmDialog({
    title: t('planner.discardTitle'),
    message: t('planner.discardMessage'),
    confirmLabel: t('planner.discard'),
  });
}

async function startNewPlan() {
  if (!(await mayDropPlan())) return;
  dropPlan();
  renderPlan();
  dom.plannerTitle.focus();
}

/** Opens a saved plan with its stored route, so it costs no route request. */
export async function openPlan(planId) {
  if (!(await mayDropPlan())) return;
  openingPlanId = planId;
  const layersBefore = openLayers();
  const tabBefore = state.sidebarTab;
  const { answer, status, problem } = await fetchPlan(planId);
  // The other tab, a selection, a tour or a dialog begun while waiting is where the rider is now.
  const wentElsewhere =
    state.selectMode ||
    state.sidebarTab !== tabBefore ||
    openLayers().some((layer) => !layersBefore.includes(layer));
  if (openingPlanId !== planId || wentElsewhere) return;
  if (status === 404) {
    toast(problem, { type: 'error' });
    await loadPlans();
    return;
  }
  if (!answer) {
    toast(t('toast.planOpenError'), { type: 'error' });
    return;
  }
  takePlan(answer);
  openPlanner();
  showPoints([...stopPoints(), ...(route?.points ?? [])]);
}

/** Keeps the plan, on screen or closed, for its rider's next sign-in. */
export const keepUnsavedDraft = () =>
  keepDraft(isUnsaved() ? { ...draft(), ...saveState() } : null);

/** Signed out, the page is left for the sign-in or loaded anew: keeps the plan as it is now. */
export function keepDraftSignedOut() {
  if (!state.user && state.planning) keepUnsavedDraft();
}

/** Opens the plan that was unsaved when its rider's session ended. */
export function resumeKeptDraft() {
  const kept = takeDraft();
  if (!kept || isUnsaved()) return;
  takePlan(kept, kept.saved);
  if (state.planning) renderPlan();
  else openPlanner();
  showPoints([...stopPoints(), ...(route?.points ?? [])]);
}

function stopPlanning() {
  state.planning = false;
  revision += 1;
  map.off('click', addClickedStop);
  map.doubleClickZoom.enable();
  clearPlannerMap();
  clearSearch();
  dom.hideElement(dom.plannerPanel);
  dom.appLayout.classList.remove('planning');
  refreshMapSize();
  releaseLayer(closePlanner);
}

// Closed, a plan that is stored as it is makes way for a new one, and so do a name and settings
// left without stops; any other plan stays for its rider to go on with.
function keepOnlyUnsaved() {
  if (state.planning) return;
  if (!state.user || stops.length === 0 || (isSaved() && !isUnsaved())) dropPlan();
  dom.planRouteButton.textContent = t(stops.length > 0 ? 'planner.resume' : 'planner.open');
}

// Back closes it through here too.
function closePlanner() {
  if (!state.planning) return;
  if (!state.user) keepUnsavedDraft();
  stopPlanning();
  keepOnlyUnsaved();
  if (state.selectedTourId) {
    selectTour(state.selectedTourId);
    return;
  }
  dom.planRouteButton.focus();
  // The phone's map is off-screen again and loads its routes when it opens (#580).
  if (!isMobileLayout()) showToursAgain();
}

// Escape empties the search first.
export function escapePlanner() {
  if (!clearSearch()) closePlanner();
}

// For the next person at this browser, nothing of the plan stays.
export function discardPlan() {
  openingPlanId = '';
  dropPlan();
  stopNaming.forget();
  if (state.planning) stopPlanning();
  keepOnlyUnsaved();
}

// Unsaved work stays on screen until the rider signs in again.
export function discardSavedPlan() {
  if (!state.planning || !isUnsaved()) discardPlan();
}

function leavePlan() {
  const focused = document.activeElement;
  dropPlan();
  closePlanner();
  keepOnlyUnsaved();
  if (currentOpenModal()) focused.focus();
}

export function setupPlanner() {
  setupPlannerSettings({
    // A round trip has no destination, so the stops are labelled anew too.
    onChange: () => {
      renderStops();
      wishChanged();
    },
  });
  setupPlannerSave({
    draft,
    isCalculating: () => calculating,
    onSaved: keepOnlyUnsaved,
    mayDropPlan,
    leavePlan,
  });
  setupPlannerSearch({ onPick: addPlace });
  window.addEventListener('pagehide', keepDraftSignedOut);
  dom.planRouteButton.addEventListener('click', openPlanner);
  dom.closePlannerButton.addEventListener('click', closePlanner);
  dom.plannerAddCentreButton.addEventListener('click', addMapCentre);
  dom.newPlanButton.addEventListener('click', startNewPlan);
  dom.plannerRetryButton.addEventListener('click', () => {
    dom.plannerTitle.focus();
    wishChanged();
  });
}
