import {
  MAX_STOPS,
  addStop,
  removeStop,
  replaceStop,
  moveStopUp,
  canPreferCurves,
  stopLabel,
  formatCoordinates,
  routeToGpx,
} from '../lib/planner.js';
import { debounce } from '../lib/debounce.js';
import { formatDistance, formatDuration } from '../lib/format.js';
import { parseErrorMessage } from '../lib/upload.js';
import * as i18n from './i18n.js';
import * as dom from './dom.js';
import { state } from './state.js';
import { apiRequest } from './api.js';
import { map, isMobileLayout, refreshMapSize } from './map.js';
import { clearRouteLayer, renderSelectedToursRoutes } from './routes.js';
import { clearPins } from './pins.js';
import { selectTour } from './tourPanel.js';
import { pushLayer, releaseLayer } from './router.js';
import { drawStops, drawPlannedRoute, clearPlannerMap, toStop } from './plannerMap.js';

const t = i18n.t;

// Long enough to place or drag a few stops before the shared routing server is asked.
const PLAN_DELAY_MS = 600;

let stops = [];
let route = null;
// Counts every change to the wish: an answer to an older one is dropped.
let revision = 0;
let awaitingAnswer = false;

const inKilometres = (kilometres) => formatDistance(kilometres, i18n.intlLocale());
const motorwayLimitKm = () => Number(dom.plannerMotorwayInput.value);
const isRoundTrip = () => dom.plannerRoundTripInput.checked;
const curvesOffered = () => canPreferCurves(stops.length);
const labelOf = (index) => stopLabel({ index, count: stops.length, roundTrip: isRoundTrip() });

function showProblem(message) {
  dom.plannerError.textContent = message;
  dom.setVisible(dom.plannerError, message !== '');
  dom.setVisible(dom.plannerRetryButton, message !== '');
}

function showRoute(planned) {
  route = planned;
  const points = planned?.points ?? [];
  drawPlannedRoute(points);
  dom.setVisible(dom.plannerResult, planned !== null);
  dom.plannerDownloadButton.disabled = planned === null;
  if (!planned) return;
  dom.plannerDistance.textContent = inKilometres(planned.distanceKm);
  dom.plannerDuration.textContent = formatDuration(planned.durationSeconds, i18n.intlLocale());
  dom.plannerMotorway.textContent = inKilometres(planned.motorwayKm);
  dom.setVisible(dom.plannerOverLimit, !planned.withinMotorwayLimit);
}

async function requestRoute() {
  const { response, networkError } = await apiRequest('/api/v1/routes/plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      stops,
      motorwayKm: motorwayLimitKm(),
      curvy: curvesOffered() && dom.plannerCurvyInput.checked,
      roundTrip: isRoundTrip(),
    }),
  });
  if (networkError) return { problem: t('errors.network') };
  if (response.ok) return { planned: await response.json() };
  return {
    problem: i18n.tApi(parseErrorMessage(await response.text(), t('errors.unexpected'))),
  };
}

function unreadableAnswer(error) {
  console.error(error);
  return { problem: t('errors.network') };
}

// One request at a time: each costs the shared routing server several of its own.
const plan = debounce(async () => {
  if (awaitingAnswer || !state.planning || stops.length < 2) return;
  const requested = revision;
  awaitingAnswer = true;
  const { planned = null, problem = '' } = await requestRoute().catch(unreadableAnswer);
  awaitingAnswer = false;
  if (revision !== requested) {
    plan();
    return;
  }
  dom.hideElement(dom.plannerBusy);
  showProblem(problem);
  showRoute(planned);
}, PLAN_DELAY_MS);

function wishChanged() {
  revision += 1;
  showProblem('');
  showRoute(null);
  dom.setVisible(dom.plannerBusy, stops.length >= 2);
  plan();
}

function stopButton({ testId, labelKey, label, icon, onClick }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-ghost planner-stop-button';
  button.dataset.testid = testId;
  button.setAttribute('aria-label', t(labelKey, { stop: label }));
  button.textContent = icon;
  button.addEventListener('click', onClick);
  return button;
}

function stopRow(stop, index) {
  const { key, params } = labelOf(index);
  const label = t(key, params);
  const row = document.createElement('li');
  row.className = 'planner-stop';
  row.dataset.testid = 'planner-stop';
  const name = document.createElement('span');
  name.className = 'planner-stop-name';
  name.textContent = label;
  const place = document.createElement('span');
  place.className = 'planner-stop-place';
  place.textContent = formatCoordinates(stop, i18n.intlLocale());
  row.append(name, place);
  if (index > 0) {
    row.append(
      stopButton({
        testId: 'planner-stop-up',
        labelKey: 'planner.moveUpAria',
        label,
        icon: '↑',
        onClick: () => changeStops(moveStopUp(stops, index)),
      }),
    );
  }
  row.append(
    stopButton({
      testId: 'planner-stop-remove',
      labelKey: 'planner.removeAria',
      label,
      icon: '✕',
      onClick: () => changeStops(removeStop(stops, index)),
    }),
  );
  return row;
}

function renderStops() {
  // Re-rendering takes the focused row button with it; the heading keeps a keyboard user in place.
  const focusWasInList = dom.plannerStops.contains(document.activeElement);
  dom.plannerStops.replaceChildren(...stops.map(stopRow));
  if (focusWasInList) dom.plannerTitle.focus();
  drawStops(
    stops.map((stop, index) => ({ stop, label: labelOf(index) })),
    (index, stop) => changeStops(replaceStop(stops, { index, stop })),
  );
  dom.setVisible(dom.plannerFull, stops.length === MAX_STOPS);
  dom.plannerAddCentreButton.disabled = stops.length === MAX_STOPS;
  dom.plannerClearButton.disabled = stops.length === 0;
  dom.plannerCurvyInput.disabled = !curvesOffered();
  dom.setVisible(dom.plannerCurvyHint, !curvesOffered());
}

function changeStops(changed) {
  if (changed === stops) return;
  stops = changed;
  renderStops();
  wishChanged();
}

const addStopAt = (position) => changeStops(addStop(stops, toStop(position)));
const addClickedStop = (event) => addStopAt(event.latlng);

function renderMotorwayLimit() {
  dom.plannerMotorwayValue.textContent = inKilometres(motorwayLimitKm());
}

function downloadGpx() {
  const gpx = routeToGpx({ name: t('planner.gpxName'), points: route.points });
  const url = URL.createObjectURL(new Blob([gpx], { type: 'application/gpx+xml' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'bikebuddy-route.gpx';
  link.click();
  URL.revokeObjectURL(url);
}

function openPlanner() {
  if (state.planning) return;
  state.planning = true;
  clearRouteLayer();
  clearPins();
  dom.appLayout.classList.add('planning');
  dom.showElement(dom.plannerPanel);
  // Two quick taps are two stops, not a zoom.
  map.doubleClickZoom.disable();
  map.on('click', addClickedStop);
  refreshMapSize();
  renderMotorwayLimit();
  renderStops();
  wishChanged();
  pushLayer(closePlanner);
  dom.plannerTitle.focus();
}

function stopPlanning() {
  state.planning = false;
  revision += 1;
  map.off('click', addClickedStop);
  map.doubleClickZoom.enable();
  clearPlannerMap();
  dom.hideElement(dom.plannerPanel);
  dom.appLayout.classList.remove('planning');
  refreshMapSize();
  releaseLayer(closePlanner);
}

// The stops stay for the next time the planner opens; Back closes it through here too.
export function closePlanner() {
  if (!state.planning) return;
  stopPlanning();
  if (state.selectedTourId) {
    selectTour(state.selectedTourId);
    return;
  }
  dom.planRouteButton.focus();
  // The phone's map is off-screen again and loads its routes when it opens (#580).
  if (!isMobileLayout()) renderSelectedToursRoutes();
}

// For the next person at this browser, nothing of the plan stays.
export function discardPlan() {
  stops = [];
  for (const input of [
    dom.plannerRoundTripInput,
    dom.plannerCurvyInput,
    dom.plannerMotorwayInput,
  ]) {
    input.checked = input.defaultChecked;
    input.value = input.defaultValue;
  }
  if (state.planning) stopPlanning();
}

export function setupPlanner() {
  dom.planRouteButton.addEventListener('click', openPlanner);
  dom.closePlannerButton.addEventListener('click', closePlanner);
  dom.plannerAddCentreButton.addEventListener('click', () => addStopAt(map.getCenter()));
  dom.plannerClearButton.addEventListener('click', () => changeStops([]));
  dom.plannerDownloadButton.addEventListener('click', downloadGpx);
  dom.plannerRetryButton.addEventListener('click', () => {
    dom.plannerTitle.focus();
    wishChanged();
  });
  dom.plannerRoundTripInput.addEventListener('change', () => {
    renderStops();
    wishChanged();
  });
  dom.plannerCurvyInput.addEventListener('change', wishChanged);
  dom.plannerMotorwayInput.addEventListener('input', () => {
    renderMotorwayLimit();
    wishChanged();
  });
}
