import { debounce } from '../lib/debounce.js';
import * as i18n from './i18n.js';
import * as dom from './dom.js';
import { state } from './state.js';
import { announce, PLAN_CLOSED, PLANS_CHANGED, TOURS_LOADED, whenAnnounced } from './events.js';
import { map, refreshMapSize, showsInitialView } from './map.js';
import {
  clearRouteLayer,
  fitAllTours,
  loadMapData,
  redrawSelectedToursInPlace,
  renderSelectedToursRoutes,
  toursAfterPlanning,
} from './routes.js';
import { clearPins } from './pins.js';
import { selectTour } from './tourPanel.js';
import { pushLayer, releaseLayer } from './router.js';
import { currentOpenModal, openModalCount } from './modal.js';
import { followRider } from './screens.js';
import { showPoints, drawPlannedRoute, fadePlannedRoute, clearPlannerMap } from './plannerMap.js';
import {
  currentStops,
  curvesOffered,
  endSelection,
  forgetStopNames,
  leaveStops,
  nameStops,
  renderStops,
  setupStopEditing,
  stopPoints,
  takeStops,
  tapMap,
} from './plannerEditing.js';
import { returnToLists } from './plannerReturn.js';
import { showFigures, showProblem, trackLineHeight } from './plannerResult.js';
import { requestRoute } from './mapServices.js';
import { fetchPlan } from './plannerRequests.js';
import { clearSearch, focusSearch } from './plannerSearch.js';
import {
  setupPlannerSave,
  renderSaveControls,
  showSavedPlan,
  isSaved,
  savedPlanId,
  hasChangesTo,
  isUnsaved,
  mayDropPlan,
  saveState,
  tellIfUnsaved,
} from './plannerSave.js';
import { loadPlans } from './planData.js';
import { keepDraft, keepDraftIfHidden, keepDraftWhileAway, takeDraft } from './keptDraft.js';
import { toast } from './toast.js';
import {
  plannerSettings,
  showSettings,
  resetSettings,
  setupPlannerSettings,
} from './plannerSettings.js';

export { detachPlan, hasChangesTo, mayDropPlan } from './plannerSave.js';

const t = i18n.t;

// Long enough to place or drag a few stops before the shared routing server is asked.
const PLAN_DELAY_MS = 600;

let route = null;
// Counts every change to the wish: an answer to an older one is dropped.
let revision = 0;
let awaitingAnswer = false;
let calculating = false;
// The saved plan being fetched: the latest one tapped wins, until the rider goes on to something else.
let openingPlanId = '';
/** The page behind it, on a phone. */
let pageScrolledTo = 0;
let showToursAgain = renderSelectedToursRoutes;
// Set by the entry, which knows what imports it.
let showPlan;

const draft = () => ({ stops: currentStops(), route, ...plannerSettings() });

function showRoute(planned) {
  route = planned;
  if (calculating) fadePlannedRoute();
  else drawPlannedRoute(planned?.points ?? []);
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
    stops: currentStops().map(({ lat, lon }) => ({ lat, lon })),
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
  calculating = currentStops().length >= 2;
  showProblem('');
  showRoute(null);
  plan();
}

// A route from before is drawn as it was; only a missing one costs a request.
function showKnownRoute(known) {
  if (!known) {
    wishChanged();
    return;
  }
  revision += 1;
  calculating = false;
  showProblem('');
  showRoute(known);
}

function renderPlan() {
  renderStops();
  nameStops();
  showKnownRoute(route);
}

/** Answers the way back to the answer, or the search for one, that is there now. */
function rememberAnswer() {
  const before = { route, revision, calculating, problem: dom.plannerError.textContent };
  return () => {
    ({ revision, calculating } = before);
    renderStops();
    nameStops();
    showProblem(before.problem);
    showRoute(before.route);
    plan();
  };
}

/** A new plan starts among the rider's tours, which is also where a search then looks first. */
async function showOwnRegion() {
  const isUnplaced = () => state.planning && currentStops().length === 0 && showsInitialView();
  if (!isUnplaced()) return;
  await loadMapData();
  if (isUnplaced()) fitAllTours();
}

export function openPlanner() {
  if (state.planning) return;
  openingPlanId = '';
  showToursAgain = toursAfterPlanning();
  pageScrolledTo = window.scrollY;
  state.planning = true;
  clearRouteLayer();
  clearPins();
  dom.appLayout.classList.add('planning');
  dom.showElement(dom.plannerPanel);
  // tapMap zooms itself, as it has a stop to take back.
  map.doubleClickZoom.disable();
  map.on('click', tapMap);
  refreshMapSize();
  renderPlan();
  // Brought back late, it may find a dialog open already.
  pushLayer(closePlanner, { below: openModalCount() });
  if (!currentOpenModal()) {
    if (currentStops().length === 0) focusSearch();
    else dom.plannerTitle.focus();
  }
  dom.plannerPanel.scrollTop = 0;
  window.scrollTo(0, 0);
  showOwnRegion();
}

function dropPlan() {
  revision += 1;
  takeStops([]);
  route = null;
  resetSettings();
  showSavedPlan(null);
}

function takePlan(plan, stored = plan) {
  revision += 1;
  clearPlannerMap();
  takeStops(plan.stops);
  route = plan.route ?? null;
  showSettings(plan);
  showSavedPlan(plan, stored);
}

async function startNewPlan() {
  if (!(await mayDropPlan())) return;
  dropPlan();
  renderPlan();
  dom.plannerTitle.focus();
}

/** Opens a saved plan with its stored route, so it costs no route request; one half changed goes on. */
export async function openPlan(planId) {
  if (hasChangesTo(planId)) {
    openPlanner();
    return;
  }
  if (!(await mayDropPlan())) return;
  openingPlanId = planId;
  const hasGoneOn = followRider();
  const { answer, status, problem } = await fetchPlan(planId);
  if (openingPlanId !== planId || hasGoneOn()) return;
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

const unsavedDraft = () => (isUnsaved() ? { ...draft(), ...saveState() } : null);

/** Keeps the plan, on screen or closed, for its rider's next sign-in. */
export const keepUnsavedDraft = () => keepDraft(unsavedDraft());

function takeKeptPlan() {
  const kept = takeDraft();
  if (!kept || isUnsaved()) return null;
  takePlan(kept, kept.saved);
  return kept;
}

/** Brings back the plan that was unsaved when the page was left or its rider's session ended. */
export function resumeKeptDraft() {
  const kept = takeKeptPlan();
  if (!kept) return;
  if (!kept.closed) {
    if (state.planning) renderPlan();
    else openPlanner();
    showPoints([...stopPoints(), ...(route?.points ?? [])]);
  }
  keepOnlyUnsaved();
}

/** The same, but behind the planner's button: by now the rider may be anywhere. */
export function holdKeptDraft() {
  if (takeKeptPlan()) keepOnlyUnsaved();
}

function stopPlanning() {
  state.planning = false;
  leaveStops();
  revision += 1;
  map.off('click', tapMap);
  map.doubleClickZoom.enable();
  clearPlannerMap();
  clearSearch();
  dom.hideElement(dom.plannerPanel);
  dom.appLayout.classList.remove('planning');
  window.scrollTo(0, pageScrolledTo);
  refreshMapSize();
  releaseLayer(closePlanner);
}

// Closed, a plan that is stored as it is makes way for a new one, and so do a name and settings
// left without stops; any other plan stays for its rider to go on with.
function keepOnlyUnsaved() {
  if (!state.planning) {
    if (!state.user || currentStops().length === 0 || (isSaved() && !isUnsaved())) dropPlan();
    dom.planRouteLabel.textContent = t(
      currentStops().length > 0 ? 'planner.resume' : 'planner.open',
    );
    // Its row says whether it is saved.
    announce(PLANS_CHANGED);
  }
  keepDraftIfHidden(unsavedDraft);
}

// Back closes it through here too.
function closePlanner() {
  if (!state.planning) return;
  if (!state.user) keepUnsavedDraft();
  const planId = savedPlanId();
  stopPlanning();
  keepOnlyUnsaved();
  tellIfUnsaved(openPlanner);
  if (state.selectedTourId) {
    selectTour(state.selectedTourId);
    return;
  }
  returnToLists(planId, { showPlan, showTours: showToursAgain });
  // Last, as TOUR_CLOSED.
  announce(PLAN_CLOSED);
}

// Escape empties the search first, then lets go of the selected stop.
export function escapePlanner() {
  if (!clearSearch() && !endSelection()) closePlanner();
}

export function forgetPlan() {
  openingPlanId = '';
  dropPlan();
  forgetStopNames();
  if (state.planning) stopPlanning();
  keepOnlyUnsaved();
}

// Unsaved work stays on screen until the rider signs in again.
export function discardSavedPlan() {
  if (!state.planning || !isUnsaved()) forgetPlan();
}

function leavePlan() {
  const focused = document.activeElement;
  dropPlan();
  closePlanner();
  keepOnlyUnsaved();
  if (currentOpenModal()) focused.focus();
}

/** For the ride that takes the plan's place on the map, which stays where it is. */
function leaveForRide() {
  showToursAgain = redrawSelectedToursInPlace;
  leavePlan();
}

/** @param {{ showPlan: (planId: string) => Promise<void> }} lists */
export function setup(lists) {
  showPlan = lists.showPlan;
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
    leavePlan,
    leaveForRide,
    close: closePlanner,
  });
  setupStopEditing({
    changed: showKnownRoute,
    named: renderSaveControls,
    route: () => route,
    rememberAnswer,
  });
  keepDraftWhileAway(unsavedDraft);
  trackLineHeight();
  // The planner can be open before a cold backend has answered with the tours.
  whenAnnounced(TOURS_LOADED, showOwnRegion);
  dom.closePlannerButton.addEventListener('click', closePlanner);
  dom.newPlanButton.addEventListener('click', startNewPlan);
  dom.plannerRetryButton.addEventListener('click', () => {
    dom.plannerTitle.focus();
    wishChanged();
  });
}
