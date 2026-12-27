import {
  MAX_STOPS,
  insertStop,
  removeStop,
  replaceStop,
  moveStop,
  reverseStops,
  canReverse,
  positionKey,
  canPreferCurves,
  stopLabel,
  stopPlace,
  nameStop,
} from '../lib/planner.js';
import { isDoubleTap } from '../lib/gestures.js';
import * as i18n from './i18n.js';
import * as dom from './dom.js';
import { state } from './state.js';
import { map, isMobileLayout, positionOf } from './map.js';
import { drawStops, insertionIndexAt, showPoints, showStopOnMap, zoomInAt } from './plannerMap.js';
import { focusStop, renderStopRows, showStopPlaces } from './plannerStops.js';
import {
  deselectStop,
  hasSelectedStop,
  renderSelection,
  selectedStopIndex,
  selectStop,
  setupStopSelection,
} from './plannerSelection.js';
import { offerUndo, withdrawNewestUndo, withdrawUndo } from './plannerUndo.js';
import {
  setupPlannerSearch,
  setSearchEnabled,
  clearSearch,
  focusAfterPick,
} from './plannerSearch.js';
import { bringStopIntoView, holdingStop } from './plannerScroll.js';
import { orderHintNeeded, stopWasDragged } from './plannerOrderHint.js';
import { plannerSettings, renderOptions } from './plannerSettings.js';
import { createStopNaming } from './stopNames.js';
import { toast } from './toast.js';

const t = i18n.t;

let stops = [];
// What the planner is told, and asked for: set up once.
let report;
// With what was there before it, in case a second one makes it a double tap.
let lastTap = null;

export const currentStops = () => stops;
export const stopPoints = () => stops.map(({ lat, lon }) => [lat, lon]);
export const curvesOffered = () => canPreferCurves(stops.length);

const isFull = () => stops.length === MAX_STOPS;
const labelOf = (index) =>
  stopLabel({ index, count: stops.length, roundTrip: plannerSettings().roundTrip });

function labelText(index) {
  const { key, params } = labelOf(index);
  return t(key, params);
}

export function renderStops() {
  renderStopRows({
    stops: stops.map((stop, index) => ({ stop, label: labelText(index) })),
    selectedIndex: selectedStopIndex(),
    onMove: reorderStops,
    onSelect: toggleStop,
    onRemove: removeStopAt,
  });
  drawStops({
    stops: stops.map((stop, index) => ({ stop, label: labelOf(index) })),
    selectedIndex: selectedStopIndex(),
    onMoved: (index, stop) => replaceStopAt(index, stop),
  });
  renderSelection({
    label: hasSelectedStop() ? labelText(selectedStopIndex()) : '',
    count: stops.length,
  });
  const takesPlaces = !isFull() || hasSelectedStop();
  dom.setVisible(dom.plannerFull, !takesPlaces);
  dom.plannerAddCentreButton.disabled = !takesPlaces;
  setSearchEnabled(takesPlaces);
  dom.setVisible(dom.plannerHint, stops.length < 2);
  // Read out with each stop all the same.
  dom.setVisible(dom.plannerOrderHint, stops.length >= 2 && orderHintNeeded());
  const { roundTrip } = plannerSettings();
  dom.setVisible(dom.plannerReverseButton, canReverse({ count: stops.length, roundTrip }));
  dom.plannerCurvyInput.disabled = !curvesOffered();
  dom.setVisible(dom.plannerCurvyHint, !curvesOffered());
  dom.plannerCurvyInput.setAttribute(
    'aria-describedby',
    curvesOffered() ? '' : dom.plannerCurvyHint.id,
  );
  renderOptions();
}

function changeStops(changed) {
  if (changed === stops) return;
  stops = changed;
  deselectStop();
  dom.plannerStopStatus.textContent = '';
  renderStops();
  report.changed();
  stopNaming.nameNext();
}

const stopNaming = createStopNaming({
  currentStops: () => (state.planning ? stops : []),
  onNamed: (named) => {
    stops = nameStop(stops, named);
    if (!state.planning) return;
    showStopPlaces(stops);
    report.named();
  },
});

/** Looks up the names that are missing. */
export const nameStops = () => stopNaming.nameNext();
export const forgetStopNames = () => stopNaming.forget();

const placeAt = (index) => stopPlace(stops[index], i18n.intlLocale());

// Only for a screen reader: the changed row is out of its sight.
function announceStop(key, index) {
  dom.plannerStopStatus.textContent = t(key, { place: placeAt(index), stop: labelText(index) });
}

function announceAddedStop(index) {
  announceStop('planner.stopAdded', index);
  if (isFull()) dom.plannerStopStatus.textContent += ` ${t('planner.full')}`;
}

// A stop moved by the arrows of the selection stays selected for the next step.
function reorderStops({ from, to }) {
  if (from === to || !stops[to]) return;
  const staysSelected = selectedStopIndex() === from;
  stopWasDragged();
  const arrowHasFocus = dom.plannerSelected.contains(document.activeElement);
  changeStops(moveStop(stops, { from, to }));
  if (staysSelected) {
    selectStop(to);
    renderStops();
    bringStopIntoView(to);
  }
  if (!arrowHasFocus) focusStop(to);
  announceStop('planner.stopMoved', to);
}

function removeStopAt(index) {
  const stop = stops[index];
  const message = t('planner.stopRemoved', { place: placeAt(index) });
  changeStops(removeStop(stops, index));
  offerUndo({ message, revert: () => changeStops(insertStop(stops, { index, stop })) });
}

function replaceStopAt(index, stop) {
  const before = stops[index];
  const message = t('planner.stopReplaced', { stop: labelText(index) });
  changeStops(replaceStop(stops, { index, stop }));
  offerUndo({
    message,
    revert: () => {
      const now = stops.findIndex((each) => positionKey(each) === positionKey(stop));
      if (now !== -1) changeStops(replaceStop(stops, { index: now, stop: before }));
    },
  });
}

/** @returns {boolean} whether a stop was selected */
export function endSelection() {
  const index = selectedStopIndex();
  if (!deselectStop()) return false;
  holdingStop({ index, change: renderStops });
  focusStop(index);
  return true;
}

function toggleStop(index) {
  if (selectedStopIndex() === index) {
    endSelection();
    return;
  }
  selectStop(index);
  holdingStop({ index, change: renderStops });
  showStopOnMap(stops[index]);
  // On a phone the search field would bring the keyboard up over the map.
  if (isMobileLayout()) focusStop(index);
  else dom.plannerSearchInput.focus({ preventScroll: true });
}

/** Replaces the selected stop; without one, the new stop goes to `index`, by itself last. */
function placeStop(stop, index = stops.length) {
  if (hasSelectedStop()) {
    const replaced = selectedStopIndex();
    replaceStopAt(replaced, stop);
    focusStop(replaced);
    return;
  }
  if (isFull()) return;
  changeStops(insertStop(stops, { index, stop }));
  announceAddedStop(index);
}

const addStopAt = (position) => placeStop(positionOf(position));

/** The first of the two taps was no stop: everything is again as it was before it. */
function takeBack(tap) {
  if (stops === tap.stops) return;
  stops = tap.stops;
  dom.plannerStopStatus.textContent = '';
  selectStop(tap.selectedIndex);
  tap.bringAnswerBack();
  if (!hasSelectedStop()) return;
  withdrawNewestUndo();
  focusStop(tap.selectedIndex);
}

/** Adds a stop at once; a second tap on the same spot takes it back and zooms in there. */
export function tapMap({ latlng, containerPoint: { x, y }, originalEvent }) {
  const tap = { x, y, time: originalEvent.timeStamp };
  if (lastTap && isDoubleTap({ first: lastTap, second: tap })) {
    takeBack(lastTap);
    lastTap = null;
    zoomInAt(latlng);
    return;
  }
  lastTap = {
    ...tap,
    stops,
    selectedIndex: selectedStopIndex(),
    bringAnswerBack: report.rememberAnswer(),
  };
  addTappedStop(latlng);
}

// On the route the stop goes between the two it lies between.
function addTappedStop(latlng) {
  if (isFull() && !hasSelectedStop()) toast(t('planner.full'));
  placeStop(positionOf(latlng), insertionIndexAt(latlng, { stops, route: report.route() }));
}

function addMapCentre() {
  addStopAt(map.getCenter());
  // The tenth stop disables the button that had the focus.
  if (isFull()) focusStop(stops.length - 1);
}

function addPlace({ lat, lon, name }) {
  const replaces = hasSelectedStop();
  placeStop({ lat, lon, name });
  const focused = document.activeElement;
  clearSearch();
  if (replaces) focused.focus();
  else focusAfterPick();
  showPoints(stopPoints());
}

function reverseRoute() {
  const { roundTrip } = plannerSettings();
  changeStops(reverseStops({ stops, roundTrip }));
  dom.plannerStopStatus.textContent = t('planner.reversed');
}

/** What was selected or undoable belongs to the stops that were on screen. */
export function leaveStops() {
  deselectStop();
  withdrawUndo();
}

/** Another plan's stops, or none; the caller renders them. */
export function takeStops(taken) {
  leaveStops();
  stops = taken;
}

/**
 * @param {{ changed: () => void, named: () => void, route: () => object | null,
 *   rememberAnswer: () => () => void }} planner
 */
export function setupStopEditing(planner) {
  report = planner;
  setupPlannerSearch({ onPick: addPlace });
  setupStopSelection({ onMove: reorderStops, onDone: endSelection });
  dom.plannerAddCentreButton.addEventListener('click', addMapCentre);
  dom.plannerReverseButton.addEventListener('click', reverseRoute);
}
