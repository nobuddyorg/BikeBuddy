import {
  MAX_STOPS,
  insertStop,
  removeStop,
  replaceStop,
  moveStop,
  reverseStops,
  canReverse,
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
import {
  drawStops,
  insertionIndexAt,
  markPin,
  showPinTitles,
  showPoints,
  showStopOnMap,
  zoomInAt,
} from './plannerMap.js';
import { leaveLine, setupLineDrag } from './plannerLineDrag.js';
import { focusStop, markStopRow, renderStopRows, showStopPlaces } from './plannerStops.js';
import {
  deselectStop,
  hasSelectedStop,
  renderSelection,
  selectedStopIndex,
  selectStop,
  setupStopSelection,
} from './plannerSelection.js';
import {
  changeCount,
  forgetChanges,
  offerUndo,
  rememberStops,
  setupPlannerUndo,
} from './plannerUndo.js';
import { setupPlannerSearch, setSearchEnabled, clearSearch, focusSearch } from './plannerSearch.js';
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

function labelText(index) {
  const { roundTrip } = plannerSettings();
  const { key, params } = stopLabel({ index, count: stops.length, roundTrip });
  return t(key, params);
}

const placeAt = (index) => stopPlace(stops[index], i18n.intlLocale());
const pinTitle = (index) => `${labelText(index)}: ${placeAt(index)}`;

export function renderStops() {
  renderStopRows({
    stops: stops.map((stop, index) => ({ stop, label: labelText(index) })),
    selectedIndex: selectedStopIndex(),
    onMove: reorderStops,
    onSelect: toggleStop,
    onRemove: removeStopAt,
    onPointed: markPin,
  });
  drawStops({
    stops: stops.map((stop, index) => ({ stop, title: pinTitle(index) })),
    selectedIndex: selectedStopIndex(),
    onMoved: replaceStopAt,
    onTapped: tapPin,
    onPointed: markStopRow,
  });
  renderSelection({
    label: hasSelectedStop() ? labelText(selectedStopIndex()) : '',
    count: stops.length,
  });
  const takesPlaces = !isFull() || hasSelectedStop();
  // On a desktop it stays, as nothing in the list below moves while a stop is selected.
  dom.setVisible(dom.plannerFull, isFull() && !(hasSelectedStop() && isMobileLayout()));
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
  rememberStops({ stops, route: report.route() });
  showChangedStops({ stops: changed, route: null });
}

function showChangedStops({ stops: changed, route }) {
  stops = changed;
  deselectStop();
  dom.plannerStopStatus.textContent = '';
  renderStops();
  report.changed(route);
  stopNaming.nameNext();
}

/** The rows are new ones, so whoever was at one stays at its place. */
function undoTo(before) {
  const row = [...dom.plannerStops.children].findIndex((each) =>
    each.contains(document.activeElement),
  );
  showChangedStops(before);
  if (row !== -1) focusStop(row);
}

const stopNaming = createStopNaming({
  currentStops: () => (state.planning ? stops : []),
  onNamed: (named) => {
    stops = nameStop(stops, named);
    if (!state.planning) return;
    showStopPlaces(stops);
    showPinTitles(stops.map((_, index) => pinTitle(index)));
    report.named();
  },
});

/** Looks up the names that are missing. */
export const nameStops = () => stopNaming.nameNext();
export const forgetStopNames = () => stopNaming.forget();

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
  const message = t('planner.stopRemoved', { place: placeAt(index) });
  changeStops(removeStop(stops, index));
  offerUndo(message);
}

function replaceStopAt(index, stop) {
  const message = t('planner.stopReplaced', { stop: labelText(index) });
  changeStops(replaceStop(stops, { index, stop }));
  offerUndo(message);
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
  forgetChanges(tap.changes);
  dom.plannerStopStatus.textContent = '';
  selectStop(tap.selectedIndex);
  tap.bringAnswerBack();
  if (hasSelectedStop()) focusStop(tap.selectedIndex);
}

const tapOf = ({ containerPoint, originalEvent }) => ({
  x: containerPoint.x,
  y: containerPoint.y,
  time: originalEvent.timeStamp,
});

const isSecondTap = (event) =>
  lastTap !== null && isDoubleTap({ first: lastTap, second: tapOf(event) });

// The first of two quick taps on the map has put a pin under the second one.
function tapPin(index, event) {
  if (isSecondTap(event)) tapMap(event);
  else toggleStop(index);
}

/** Adds a stop at once; a second tap on the same spot takes it back and zooms in there. */
export function tapMap(event) {
  const { latlng } = event;
  if (isSecondTap(event)) {
    takeBack(lastTap);
    lastTap = null;
    zoomInAt(latlng);
    return;
  }
  lastTap = {
    ...tapOf(event),
    stops,
    changes: changeCount(),
    selectedIndex: selectedStopIndex(),
    bringAnswerBack: report.rememberAnswer(),
  };
  addTappedStop(latlng);
}

// On the route the stop goes between the two it lies between.
const indexAt = (latlng) => insertionIndexAt(latlng, { stops, route: report.route() });

function addTappedStop(latlng) {
  if (isFull() && !hasSelectedStop()) toast(t('planner.full'));
  placeStop(positionOf(latlng), indexAt(latlng));
}

// A selected stop stays where it is: the line was taken, not that stop.
function addDraggedStop(index, stop) {
  changeStops(insertStop(stops, { index, stop }));
  announceAddedStop(index);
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
  else focusSearch();
  showPoints(stopPoints());
}

function reverseRoute() {
  const { roundTrip } = plannerSettings();
  changeStops(reverseStops({ stops, roundTrip }));
  dom.plannerStopStatus.textContent = t('planner.reversed');
}

/** What was selected or undoable belongs to the stops that were on screen. */
export function leaveStops() {
  leaveLine();
  deselectStop();
  forgetChanges();
}

/** Another plan's stops, or none; the caller renders them. */
export function takeStops(taken) {
  leaveStops();
  stops = taken;
}

/**
 * @param {{ changed: (route: object | null) => void, named: () => void, route: () => object | null,
 *   rememberAnswer: () => () => void }} planner `changed`: with the route to the stops, if it is known
 */
export function setupStopEditing(planner) {
  report = planner;
  setupPlannerUndo({ onUndo: undoTo });
  setupPlannerSearch({ onPick: addPlace });
  setupLineDrag({
    // Without its answer the line on the map is one from before.
    canDrag: () => state.planning && !isFull() && report.route() !== null,
    indexAt,
    onDropped: addDraggedStop,
  });
  setupStopSelection({ onMove: reorderStops, onDone: endSelection });
  dom.plannerAddCentreButton.addEventListener('click', addMapCentre);
  dom.plannerReverseButton.addEventListener('click', reverseRoute);
}
