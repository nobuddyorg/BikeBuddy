// The days of an open trip and the nights between them, one ordered list. Its buttons say with
// `data-action` what a press does and its fields with `data-field` what they set, so that no row binds
// anything but its drag.
import { setPlanB, setRestDays, swapPlanB } from '../lib/tripBlocks.js';
import { restDayIds } from '../lib/tripDays.js';
import { tripListRows } from '../lib/tripListRows.js';
import * as i18n from './i18n.js';
import * as dom from './tripDom.js';
import { showItems } from './keyedList.js';
import { pointFrom } from './linePointing.js';
import { openRide, removeRide } from './dayRides.js';
import { goRound } from './tripClosures.js';
import { leaveAt } from './tripDayAdvice.js';
import { dayCard, restCard, skippedCard } from './tripDayCard.js';
import { openRoads, planBreaks, roadsAsTrip, setFromField } from './tripDaySettings.js';
import { isDragging } from './tripDrag.js';
import { makeDayMovable } from './tripDayFiles.js';
import { readTrip } from './tripKnown.js';
import { nightRow } from './tripNightRow.js';
import { openDayMenu, openStopMenu } from './tripMenus.js';
import { addStopTo, changeStart } from './tripPlaces.js';
import { retryRoute } from './tripRoutes.js';
import { openMoveNight, openPlacesOnTheWay, openStay } from './tripScreens.js';
import { selectedInTrip, selectInTrip } from './tripSelection.js';
import { applyWithUndo } from './tripNotice.js';
import { applyChange } from './tripTalk.js';
import { trip } from './tripStore.js';

const t = i18n.t;

const KEY_STEPS = { ArrowUp: -1, ArrowDown: 1 };
const ROW_BUTTONS = '.trip-day > .trip-row > .trip-row-main, .trip-night .trip-row-main';

const isSelection = (wanted) =>
  Object.entries(wanted).every(([name, id]) => selectedInTrip()[name] === id);

/** Pressed again, the day closes, and a hotel or stop leaves its day selected. */
function selectDay({ dataset: { dayId } }) {
  const isOpen = isSelection({ dayId, stayId: '' });
  selectInTrip({ dayId: isOpen ? '' : dayId });
}

function selectStay({ dataset: { dayId, stayId } }) {
  selectInTrip(isSelection({ stayId }) ? {} : { dayId, stayId });
}

const selectStop = ({ dataset: { dayId, stopId } }) =>
  selectInTrip({ dayId, stopId: isSelection({ stopId }) ? '' : stopId });

/** The night whose rest days were changed last: at none, the way back stays where it was. */
let steppedDayId = '';

const stepRests =
  (step) =>
  ({ dataset: { dayId } }) => {
    steppedDayId = dayId;
    applyChange(
      setRestDays(trip(), {
        dayId,
        count: restDayIds(trip(), dayId).length + step,
        newId: () => crypto.randomUUID(),
      }),
      { label: t('trip.did.restDays'), group: `rest:${dayId}` },
    );
  };

/** @type {Record<string, (button: HTMLElement) => unknown>} */
const ACTIONS = {
  'select-day': selectDay,
  'select-stay': selectStay,
  'select-stop': selectStop,
  'day-menu': openDayMenu,
  'stop-menu': openStopMenu,
  'retry-route': ({ dataset: { dayId } }) => retryRoute(dayId),
  'open-stay': ({ dataset: { stayId } }) => openStay({ stayId }),
  'move-night': ({ dataset: { dayId } }) => openMoveNight({ dayId }),
  'change-start': changeStart,
  'fewer-rests': stepRests(-1),
  'more-rests': stepRests(1),
  'add-stop': ({ dataset: { dayId } }) => addStopTo(dayId),
  'make-movable': ({ dataset: { dayId } }) => makeDayMovable(dayId),
  'swap-plan-b': ({ dataset: { dayId } }) =>
    applyChange(swapPlanB(trip(), { dayId }), { label: t('trip.did.swappedPlanB') }),
  'remove-plan-b': ({ dataset: { dayId } }) =>
    applyWithUndo(setPlanB(trip(), { dayId }), { label: t('trip.did.planB') }),
  'open-roads': ({ dataset: { dayId } }) => openRoads(dayId),
  'roads-as-trip': ({ dataset: { dayId } }) => roadsAsTrip(dayId),
  'plan-breaks': ({ dataset: { dayId, minutes } }) => planBreaks(dayId, Number(minutes)),
  'leave-at': leaveAt,
  'go-round': goRound,
  'find-fuel': ({ dataset: { dayId } }) => openPlacesOnTheWay({ dayId, kind: 'fuel' }),
  'open-ride': openRide,
  'remove-ride': removeRide,
};

/** What a button is about, by which it is found again after the list was drawn anew. */
const matching = ({ action, field, dayId, stayId, stopId, tourId }) =>
  Object.entries({
    action,
    field,
    'day-id': dayId,
    'stay-id': stayId,
    'stop-id': stopId,
    'tour-id': tourId,
  })
    .filter(([, value]) => value)
    .map(([name, value]) => `[data-${name}="${value}"]`)
    .join('');

/** Where the focus is, and how to give it back to the same thing or, once that is gone, its neighbour. */
function rememberFocus() {
  const { activeElement } = document;
  if (!dom.tripDays.contains(activeElement)) return () => {};
  const position = [...dom.tripDays.children].findIndex((row) => row.contains(activeElement));
  const about = matching(activeElement.dataset);
  return () => {
    if (document.activeElement === activeElement) return;
    const rows = [...dom.tripDays.children];
    const neighbour = rows[position] ?? rows.at(-1);
    const same = activeElement.isConnected
      ? activeElement
      : about && dom.tripDays.querySelector(`${about}:not(:disabled)`);
    (same || neighbour?.querySelector('button') || dom.addTripDayButton).focus({
      preventScroll: true,
    });
  };
}

const ROWS = {
  day: ({ reading }, drawn) => dayCard(reading, drawn),
  rests: ({ dayIds }, drawn) => restCard(dayIds, drawn),
  night: nightRow,
  skipped: ({ day }, drawn) => skippedCard(day, drawn),
};

let lastPressed = '';

/** The second click of a double click lands on whatever has moved under the pointer. */
function press(button, { detail }) {
  const pressed = matching(button.dataset);
  if (detail >= 2 && pressed !== lastPressed) return;
  lastPressed = pressed;
  ACTIONS[button.dataset.action](button);
}

let isWaiting = false;

/** Not while a row is dragged: what was known then is drawn once it is dropped. */
function drawAfterDrag() {
  if (isWaiting) return;
  isWaiting = true;
  requestAnimationFrame(() => {
    isWaiting = false;
    if (trip()) renderDays();
  });
}

/** What of the days and nights has changed; the focus stays on what it was on. */
export function renderDays() {
  if (isDragging()) {
    drawAfterDrag();
    return;
  }
  const giveFocusBack = rememberFocus();
  const drawn = { known: readTrip(), selection: selectedInTrip(), steppedDayId };
  const rows = tripListRows(drawn.known.trip, { selectedDayId: drawn.selection.dayId });
  showItems(
    dom.tripDays,
    rows.map((row) => ROWS[row.kind](row, drawn)),
  );
  giveFocusBack();
}

/** Opens what was selected and shows it; the map marks it in tripMap.js. */
export function showSelection() {
  steppedDayId = '';
  renderDays();
  const selected = [...dom.tripDays.querySelectorAll('.selected')].at(-1);
  selected?.scrollIntoView({ block: 'nearest' });
}

// Only through the rows; their order changes by dragging or in the menu.
function stepByKey(event) {
  if (!(event.key in KEY_STEPS) || !event.target.matches(ROW_BUTTONS)) return;
  const buttons = [...dom.tripDays.querySelectorAll(ROW_BUTTONS)];
  // The key would scroll the page as well.
  event.preventDefault();
  buttons[buttons.indexOf(event.target) + KEY_STEPS[event.key]]?.focus();
}

export function setupDays() {
  // Several days of rest have no line.
  pointFrom({ list: dom.tripDays, idOf: ({ dataset: { dayIds } }) => dayIds });
  dom.tripDays.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (button) press(button, event);
  });
  dom.tripDays.addEventListener('change', ({ target }) => setFromField(target));
  dom.tripDays.addEventListener('keydown', stepByKey);
}
