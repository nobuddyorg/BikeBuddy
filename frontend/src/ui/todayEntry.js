// The way into Today from an open trip: the switch between Today and the plan, and that a trip opens on
// Today while it runs. Today itself, todayPanel.js, and its styles load once the trip runs.
import { isUnderWay, todayView } from '../lib/todayView.js';
import { hideElement, setVisible } from './dom.js';
import { announce, WEATHER_CHANGED } from './events.js';
import { localToday, minuteOfDay } from './localToday.js';
import { selectLine } from './lineSelection.js';
import { map, whenCameraFree } from './map.js';
import { syncUrl } from './router.js';
import { lazily } from './screens.js';
import { state } from './state.js';
import { loadStyles } from './styles.js';
import { askForWay, stopAskingForWay, wayBetween } from './todayWay.js';
import { today as todaySection, showPlanButton, showTodayButton } from './todayDom.js';
import { tripContent, tripPanel, tripView } from './tripDom.js';
import { selectedInTrip, selectInTrip } from './tripSelection.js';

/** @typedef {import('../lib/todayView.js').Today} Today */
/** @typedef {import('./tripKnown.js').Known} Known */

/** @type {typeof import('./todayPanel.js') | undefined} */
let screen;
const loadToday = lazily(async () => {
  [screen] = await Promise.all([import('./todayPanel.js'), loadStyles('today')]);
  return screen;
});

/** What was drawn last, also for a tap on the switch. @type {{ today: Today, known: Known } | undefined} */
let shown;
/** A trip opens by itself on Today only once, not again after the rider went to its plan. */
let hasOpened = false;
/** Also before and after the trip, once a link has asked for it. */
let wasAskedFor = false;
/** The day Today has selected, so that the map shows it and its closed roads are looked up. */
let followedDayId = '';

const SHOWS_TODAY = 'shows-today';
const ONE_MINUTE_MS = 60_000;
let nextMinute;

/** A phone on the handlebar shows Today for hours, and its times are only true now. */
function drawAgainInAMinute() {
  clearTimeout(nextMinute);
  if (state.todayOpen) nextMinute = setTimeout(() => announce(WEATHER_CHANGED), ONE_MINUTE_MS);
}

function leaveAddress() {
  if (!state.todayOpen) return;
  state.todayOpen = false;
  syncUrl();
}

/** On a phone the map is lower beside Today (css/trip-map.css), and its day is still to be seen on it. @param {Today} today */
function showDayOnMap({ dayId }) {
  // Leaflet says only with the next frame that it is about to zoom.
  requestAnimationFrame(() =>
    whenCameraFree(() => {
      map.invalidateSize();
      if (state.todayOpen && selectedInTrip().dayId === dayId) selectLine(dayId);
    }),
  );
}

function showParts() {
  const { todayOpen } = state;
  setVisible(tripContent, !todayOpen);
  tripPanel.classList.toggle(SHOWS_TODAY, todayOpen);
  showTodayButton.setAttribute('aria-pressed', String(todayOpen));
  showPlanButton.setAttribute('aria-pressed', String(!todayOpen));
  if (!todayOpen) hideElement(todaySection);
}

/** Its day is selected, and stays it past midnight; whoever selects something else wants the plan of that. @param {Today} today */
function followDay(today) {
  if (!state.todayOpen) {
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
  if ((dayId && dayId !== today.dayId) || stayId || stopId) leaveAddress();
}

/** Nothing of Today, for a trip without a date and one that does not run. */
function hideToday() {
  shown = undefined;
  clearTimeout(nextMinute);
  hideElement(tripView);
  hideElement(todaySection);
  tripPanel.classList.remove(SHOWS_TODAY);
  stopAskingForWay();
}

async function draw() {
  try {
    await loadToday();
  } catch (error) {
    console.warn(error); // without a network, and never loaded before: the plan is there
    leaveAddress();
    showParts();
    hideToday();
    return;
  }
  // The trip was closed, or has lost its date.
  if (!shown) return;
  setVisible(tripView, true);
  if (state.todayOpen) screen.showToday(shown);
  else screen.leavePosition();
}

/** Called on each drawing of the open trip. @param {Known} known */
export async function renderToday(known) {
  const { trip, routes, schedules } = known;
  const now = { date: localToday(), minute: minuteOfDay() };
  const today = todayView({ trip, routes, schedules, now, wayBetween });
  const isFirst = !hasOpened;
  hasOpened = true;
  if (state.todayOpen) wasAskedFor = true;
  if (!today || (!isUnderWay(today) && !wasAskedFor)) {
    leaveAddress();
    hideToday();
    return;
  }
  if (isFirst && isUnderWay(today) && !state.openDayId) state.todayOpen = true;
  shown = { today, known };
  const isNew = state.todayOpen && !tripPanel.classList.contains(SHOWS_TODAY);
  followDay(today);
  showParts();
  if (isNew && isUnderWay(today)) showDayOnMap(today);
  drawAgainInAMinute();
  if (state.todayOpen) askForWay(today, known);
  await draw();
}

/** For the panel that closes or opens another trip. */
export function leaveToday() {
  hasOpened = false;
  wasAskedFor = false;
  followedDayId = '';
  hideToday();
  screen?.leavePosition();
}

async function switchTo(todayOpen) {
  if (!shown || state.todayOpen === todayOpen) return;
  state.todayOpen = todayOpen;
  syncUrl();
  await renderToday(shown.known);
  // The browser holds on to what it showed before, which would leave this button below the map.
  tripPanel.scrollIntoView();
}
showTodayButton.addEventListener('click', () => switchTo(true));
showPlanButton.addEventListener('click', () => switchTo(false));
