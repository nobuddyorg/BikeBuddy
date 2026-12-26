// The way into Today from an open trip: when it is offered (tripView.js), and that a trip opens on it while
// it runs. Today itself, todayPanel.js, and its styles load once the trip runs.
import { isUnderWay, todayView } from '../lib/todayView.js';
import { hideElement } from './dom.js';
import { announce, WEATHER_CHANGED } from './events.js';
import { localToday, minuteOfDay } from './localToday.js';
import { selectLine } from './lineSelection.js';
import { map, whenCameraFree } from './map.js';
import { lazily } from './screens.js';
import { state } from './state.js';
import { loadStyles } from './styles.js';
import { askForWay, stopAskingForWay, wayBetween } from './todayWay.js';
import { today as todaySection } from './todayDom.js';
import { selectedInTrip, selectInTrip } from './tripSelection.js';
import { goToView, isView, leaveView, offerView, viewIsDrawing } from './tripView.js';

/** @typedef {import('../lib/todayView.js').Today} Today */
/** @typedef {import('./tripKnown.js').Known} Known */

/** @type {typeof import('./todayPanel.js') | undefined} */
let screen;
const loadToday = lazily(async () => {
  [screen] = await Promise.all([import('./todayPanel.js'), loadStyles('today')]);
  return screen;
});

/** What was drawn last. @type {{ today: Today, known: Known } | undefined} */
let shown;
/** A trip opens by itself on Today only once, not again after the rider went to its plan. */
let hasOpened = false;
/** Also before and after the trip, once a link has asked for it. */
let wasAskedFor = false;
/** The day Today has selected, so that the map shows it and its closed roads are looked up. */
let followedDayId = '';
/** Whether Today was shown by the last drawing. */
let wasShown = false;

const ONE_MINUTE_MS = 60_000;
let nextMinute;

/** A phone on the handlebar shows Today for hours, and its times are only true now. */
function drawAgainInAMinute() {
  clearTimeout(nextMinute);
  if (isView('today')) nextMinute = setTimeout(() => announce(WEATHER_CHANGED), ONE_MINUTE_MS);
}

/** On a phone the map is lower beside Today (css/trip-map.css), and its day is still to be seen on it. @param {Today} today */
function showDayOnMap({ dayId }) {
  // Leaflet says only with the next frame that it is about to zoom.
  requestAnimationFrame(() =>
    whenCameraFree(() => {
      map.invalidateSize();
      if (isView('today') && selectedInTrip().dayId === dayId) selectLine(dayId);
    }),
  );
}

/** Its day is selected, and stays it past midnight; whoever selects something else wants the plan of that. @param {Today} today */
function followDay(today) {
  if (!isView('today')) {
    followedDayId = '';
    return;
  }
  if (!isUnderWay(today)) return;
  if (followedDayId !== today.dayId) {
    followedDayId = today.dayId;
    selectInTrip({ dayId: today.dayId });
    return;
  }
  const { dayId, stayId, stopId } = selectedInTrip();
  if ((dayId && dayId !== today.dayId) || stayId || stopId) leaveView('today');
}

/** Nothing of Today, for a trip without a date and one that does not run. */
function hideToday() {
  shown = undefined;
  clearTimeout(nextMinute);
  wasShown = false;
  hideElement(todaySection);
  stopAskingForWay();
}

async function draw() {
  try {
    await loadToday();
  } catch (error) {
    console.warn(error); // without a network, and never loaded before: the plan is there
    offerView('today', false);
    hideToday();
    return;
  }
  // The trip was closed, or has lost its date.
  if (!shown) return;
  if (isView('today')) screen.showToday(shown);
  else screen.leavePosition();
}

/** Called on each drawing of the open trip. @param {Known} known */
export function renderToday(known) {
  const { trip, routes, schedules } = known;
  const now = { date: localToday(), minute: minuteOfDay() };
  const today = todayView({ trip, routes, schedules, now, wayBetween });
  const isFirst = !hasOpened;
  hasOpened = true;
  if (isView('today')) wasAskedFor = true;
  if (!today || (!isUnderWay(today) && !wasAskedFor)) {
    offerView('today', false);
    hideToday();
    return;
  }
  if (isFirst && isUnderWay(today) && !state.openDayId && isView('')) goToView('today');
  shown = { today, known };
  followDay(today);
  offerView('today', true);
  const isShown = isView('today');
  const isNew = isShown && !wasShown;
  wasShown = isShown;
  if (!isShown) hideElement(todaySection);
  if (isNew && isUnderWay(today)) showDayOnMap(today);
  drawAgainInAMinute();
  if (isShown) askForWay(today, known);
  viewIsDrawing(draw());
}

/** For the panel that closes or opens another trip. */
export function leaveToday() {
  hasOpened = false;
  wasAskedFor = false;
  followedDayId = '';
  hideToday();
  screen?.leavePosition();
}
