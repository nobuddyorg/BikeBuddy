// The days of an open trip and the nights between them, one ordered list. Its buttons say with
// `data-action` what a press does, so that no row binds anything itself.
import { dayDates, dayNumbers, readDays, stayIdOf } from '../lib/tripDays.js';
import { dayFigures } from '../lib/tripFigures.js';
import * as dom from './tripDom.js';
import { createDayCard } from './tripDayCard.js';
import { createNightRow } from './tripNightRow.js';
import { openDayMenu, openStopMenu } from './tripMenus.js';
import { retryRoute } from './tripRoutes.js';
import { openMoveNight, openStay } from './tripScreens.js';
import { selectedInTrip, selectInTrip } from './tripSelection.js';
import { routes, trip } from './tripStore.js';

const selectDay = ({ dataset: { dayId } }) =>
  selectInTrip({ dayId: selectedInTrip().dayId === dayId ? '' : dayId });

/** @type {Record<string, (button: HTMLElement) => unknown>} */
const ACTIONS = {
  'select-day': selectDay,
  'day-menu': openDayMenu,
  'stop-menu': openStopMenu,
  'retry-route': ({ dataset: { dayId } }) => retryRoute(dayId),
  'open-stay': ({ dataset: { stayId } }) => openStay({ stayId }),
  'move-night': ({ dataset: { dayId } }) => openMoveNight({ dayId }),
};

function markRows() {
  const { dayId } = selectedInTrip();
  for (const head of dom.tripDays.querySelectorAll('[data-action="select-day"]')) {
    const isSelected = head.dataset.dayId === dayId;
    head.setAttribute('aria-expanded', String(isSelected));
    head.closest('li').classList.toggle('selected', isSelected);
  }
}

/** All days and nights anew; the focus stays on what it was on. */
export function renderDays() {
  const { activeElement } = document;
  const { action, dayId, stayId } = dom.tripDays.contains(activeElement)
    ? activeElement.dataset
    : {};
  const known = {
    trip: trip(),
    routes: routes(),
    numbers: dayNumbers(trip()),
    dates: dayDates(trip()),
    figures: dayFigures(trip(), routes()),
  };
  const items = readDays(trip()).flatMap((reading) => [
    createDayCard(reading, known),
    ...(stayIdOf(reading.day) || reading.kind === 'open' ? [createNightRow(reading, known)] : []),
  ]);
  dom.tripDays.replaceChildren(...items);
  markRows();
  if (!action) return;
  const same = [...dom.tripDays.querySelectorAll(`[data-action="${action}"]`)].find(
    ({ dataset }) => dataset.dayId === dayId && dataset.stayId === stayId,
  );
  same?.focus({ preventScroll: true });
}

/** Marks what was selected and shows it; the map does the same in tripMap.js. */
export function markSelectedRows() {
  markRows();
  dom.tripDays.querySelector('.selected')?.scrollIntoView({ block: 'nearest' });
}

export function setupDays() {
  dom.tripDays.addEventListener('click', ({ target }) => {
    const button = target.closest('[data-action]');
    if (button) ACTIONS[button.dataset.action](button);
  });
}
