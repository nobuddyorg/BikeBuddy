// An open trip on the map: a line for each day that is ridden, what lies along it, and what a tap means.
import { lineOfRoute, placeOnLine, straightLine } from '../lib/dayLine.js';
import { leastDetourIndex } from '../lib/detour.js';
import { formatDay, formatDistance } from '../lib/format.js';
import { changeStop } from '../lib/tripChanges.js';
import { dayColours, dayDates, dayNumbers, readDays } from '../lib/tripDays.js';
import { dayFigures } from '../lib/tripFigures.js';
import { dayNames } from '../lib/tripNames.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import { hideElement, mapEmptyOverlay, mapLoadErrorOverlay } from './dom.js';
import { hideLines, liftLine, selectLine, showLines } from './lineSelection.js';
import { map, positionOf, whenCameraFree } from './map.js';
import { renderPins } from './pins.js';
import { withRides } from './plannedVsRidden.js';
import { checkRoadChooser, closeRoadChooser } from './roadChooser.js';
import { ALL_TOURS_PADDING_PX, fitToPoints } from './routes.js';
import { putIntoDay } from './tripIdeas.js';
import { addStopAt, closeLineMenu, openLineMenu } from './tripLineMenu.js';
import { nameNewPlaces } from './tripNaming.js';
import { applyWithUndo } from './tripNotice.js';
import { clearTripPins, drawTripPins } from './tripPins.js';
import { routeStatus } from './tripRoutes.js';
import { moveNight, openStay } from './tripScreens.js';
import { selectedInTrip, selectInTrip } from './tripSelection.js';
import { routes, trip } from './tripStore.js';
import { applyChange, sayRefusal } from './tripTalk.js';

const t = i18n.t;
const L = window.L;

// A town with the roads around it, as for a lone stop of the planner.
const CLOSEST_ZOOM = 12;
const OPEN_MENU = '.trip-menu:not(.hidden), .line-chooser:not(.hidden)';

let isFitted = false;
/** The day the map shows as selected, '' for none. */
let shownDayId = '';
// What is selected on the map itself is in view already.
let isTapped = false;
/** What a tap was made on: only later it is clear that it was no double tap. */
let atTap = { isMenuOpen: false, dayId: '' };
/** What was last drawn of each day, for as long as its next route is calculated. */
const lastPoints = new Map();

const readingOf = (dayId) => readDays(trip()).find(({ day }) => day.id === dayId);
const placesOf = ({ from, day, to }) => [from, ...day.stops, to].filter(({ unknown }) => !unknown);
const pointOf = ({ lat, lon }) => [lat, lon];

function selectOnMap(selected) {
  isTapped = true;
  selectInTrip(selected);
  isTapped = false;
}

/** The road as far as it is known. */
function pathOf(reading, route) {
  const { id } = reading.day;
  if (route) {
    const { points } = lineOfRoute(route);
    lastPoints.set(id, points);
    return { parts: [points] };
  }
  const last = lastPoints.get(id);
  if (last && routeStatus(id).state !== 'failed') return { parts: [last], draft: 'old' };
  return { parts: [straightLine(placesOf(reading)).points], draft: 'straight' };
}

/** @returns {import('./lineSelection.js').MapLine[]} the id of a line is its day's */
function linesOf() {
  const numbers = dayNumbers(trip());
  const colours = dayColours(trip());
  const names = dayNames(trip());
  const dates = dayDates(trip());
  // Worked out once: with its settings for each day it is the dearest part of a drawing.
  const routed = routes();
  const figures = dayFigures(trip(), routed);
  const locale = i18n.intlLocale();
  const metaOf = (dayId) => {
    const { distanceKm, isEstimate } = figures.get(dayId);
    const distance = formatDistance(distanceKm, locale);
    const date = dates.get(dayId);
    return [
      date && formatDay(date, locale),
      isEstimate ? t('trip.about', { value: distance }) : distance,
    ]
      .filter(Boolean)
      .join(' · ');
  };
  return readDays(trip())
    .filter(({ day }) => routed.has(day.id))
    .map((reading) => {
      const { id } = reading.day;
      const number = numbers.get(id);
      return {
        id,
        number,
        ...colours.get(id),
        isPlanned: true,
        ...pathOf(reading, routed.get(id).route),
        label: names.get(id) || t('trip.day', { number }),
        meta: metaOf(id),
      };
    });
}

/** What was tapped on the day's line, or beside it while there is none. */
function spotOf(reading, tap) {
  const { route } = routes().get(reading.day.id);
  if (!route) return { place: tap, leg: placeOnLine(straightLine(placesOf(reading)), tap).leg };
  const { leg, lat, lon } = placeOnLine(lineOfRoute(route), tap);
  return { place: { lat, lon }, leg };
}

const placeAt = ({ x, y }) => positionOf(map.mouseEventToLatLng({ clientX: x, clientY: y }));

function openMenuOfDay({ id: dayId, x, y }) {
  // What was ridden on a day of rest has no plan to change.
  if (!routes().has(dayId)) return;
  const reading = readingOf(dayId);
  if (reading.day.lineId) {
    sayRefusal('exactLine');
    return;
  }
  openLineMenu({ dayId, ...spotOf(reading, placeAt({ x, y })), at: { x, y } });
}

/** A tap beside all lines while a day is open: one more stop, or first the question where it ends. */
function useFreeSpot(latLng) {
  // It only closed the menu, or missed one of the roads there are to choose from.
  const { isMenuOpen, dayId } = atTap;
  if (isMenuOpen || dayId !== selectedInTrip().dayId) return;
  const reading = readingOf(dayId);
  if (!reading) return;
  const place = positionOf(latLng);
  const { day, kind } = reading;
  const last = day.stops.length;
  if (day.end.kind === 'open') {
    const { left, top } = map.getContainer().getBoundingClientRect();
    const { x, y } = map.latLngToContainerPoint(latLng);
    openLineMenu({ dayId, place, leg: last, at: { x: left + x, y: top + y } });
    return;
  }
  const leg = kind === 'open' ? last : leastDetourIndex({ places: placesOf(reading), place });
  // One click too many in the map is easily made, and not easily seen in the day.
  addStopAt({ dayId, place, leg }, applyWithUndo);
}

function tapHotel({ stayId, dayIds }) {
  const selected = selectedInTrip();
  if (selected.stayId === stayId) {
    openStay({ stayId });
    return;
  }
  const dayId = dayIds.includes(selected.dayId) ? selected.dayId : dayIds[0];
  selectOnMap({ dayId, stayId });
}

function moveStopTo({ stopId, place }) {
  const changes = { ...place, name: '' };
  applyChange(changeStop(trip(), { stopId, changes }), { label: t('trip.did.stopMoved') });
}

/** The hotels and stops of the plan; what was ridden has none. */
function drawPins() {
  if (isLookingBack()) {
    clearTripPins();
    return;
  }
  drawTripPins({
    onHotel: tapHotel,
    onStop: selectOnMap,
    onIdea: putIntoDay,
    onHotelMoved: ({ dayId, place }) => moveNight({ dayId, place: { name: '', ...place } }),
    onStopMoved: moveStopTo,
  });
}

function showWholeTrip() {
  const { start, stays, days } = trip();
  const slept = stays.filter(({ id }) => days.some(({ end }) => end.stayId === id));
  const parts = withRides(linesOf()).flatMap(({ parts: planned, ridden = [] }) => [
    ...planned,
    ...ridden,
  ]);
  fitToPoints([...parts, [start, ...slept].map(pointOf)], ALL_TOURS_PADDING_PX);
}

const isLookingBack = () => state.tripView === 'look-back';

/** What became of a day in the place of its plan, which stays where nothing was ridden. @param {import('./lineSelection.js').MapLine[]} lines */
const onlyRidden = (lines) =>
  lines.map(({ ridden, ...line }) =>
    ridden ? { ...line, parts: ridden, isPlanned: false, draft: undefined } : line,
  );

/** What a tap means: looked back on, nothing of the trip is changed on the map. */
const listening = () =>
  isLookingBack() ? { onMenu: () => {} } : { onMenu: openMenuOfDay, onMiss: useFreeSpot };

/** Draws the days as they are now, and shows the whole trip the first time. */
export function drawTrip() {
  if (state.planning || state.selectedTourId) return;
  [mapEmptyOverlay, mapLoadErrorOverlay].forEach(hideElement);
  nameNewPlaces();
  if (isLookingBack()) closeRoadChooser();
  else checkRoadChooser(selectedInTrip().dayId);
  showLines({
    lines: isLookingBack() ? onlyRidden(withRides(linesOf())) : withRides(linesOf()),
    selected: selectedInTrip().dayId,
    closestZoom: CLOSEST_ZOOM,
    onSelect: (dayId) => selectOnMap({ dayId }),
    // Not at a place on the map, so all of it is shown again.
    onLeave: () => selectInTrip({ dayId: '' }),
    ...listening(),
  });
  drawPins();
  if (isFitted) return;
  isFitted = true;
  renderPins();
  showWholeTrip();
}

/** Only as far as needed. */
function bringIntoView(places) {
  const bounds = L.latLngBounds(places.map(pointOf));
  if (places.length === 0 || map.getBounds().contains(bounds)) return;
  whenCameraFree((moveOptions) =>
    map.fitBounds(bounds, {
      padding: [ALL_TOURS_PADDING_PX, ALL_TOURS_PADDING_PX],
      maxZoom: Math.max(map.getZoom(), CLOSEST_ZOOM),
      ...moveOptions,
    }),
  );
}

/** The hotel or stop that is selected, or a day without a line of its own. */
function placesSelected({ dayId, stayId, stopId }) {
  const { days, stays } = trip();
  const place = [...stays, ...days.flatMap(({ stops }) => stops)].find(
    ({ id }) => id === (stayId || stopId),
  );
  if (place) return [place];
  const reading = readingOf(dayId);
  return reading && !routes().has(dayId) ? placesOf(reading) : [];
}

/** Does on the map what tripDays.js does in the list. */
export function markSelectedOnMap() {
  const selected = selectedInTrip();
  const { dayId } = selected;
  const isOtherDay = dayId !== shownDayId;
  shownDayId = dayId;
  checkRoadChooser(dayId);
  drawPins();
  if (isTapped) liftLine(dayId);
  else if (!dayId && isOtherDay) {
    liftLine('');
    showWholeTrip();
  } else if (isOtherDay && routes().has(dayId)) selectLine(dayId);
  else {
    liftLine(dayId);
    bringIntoView(placesSelected(selected));
  }
}

export function clearTripMap() {
  isFitted = false;
  shownDayId = '';
  lastPoints.clear();
  closeLineMenu();
  closeRoadChooser();
  hideLines();
  clearTripPins();
}

// Before the menus hear of it and close.
document.addEventListener(
  'pointerdown',
  () => {
    atTap = {
      isMenuOpen: document.querySelector(OPEN_MENU) !== null,
      dayId: selectedInTrip().dayId,
    };
  },
  { capture: true },
);
