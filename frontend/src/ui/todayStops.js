// The stops of today: a tick for each, and "Skip" while it lies ahead.
import { formatClock } from '../lib/format.js';
import { skipStops, tickStop, untickStop } from '../lib/tripChanges.js';
import * as i18n from './i18n.js';
import { createTextSpan, setVisible } from './dom.js';
import { showItems } from './keyedList.js';
import { todayStops } from './todayDom.js';
import { applyWithUndo } from './tripNotice.js';
import { placeName } from './tripStopRow.js';
import { trip } from './tripStore.js';
import { applyChange } from './tripTalk.js';

const t = i18n.t;

/** @typedef {import('../lib/todayView.js').TodayStop} TodayStop */

function createTick({ stopId, place }) {
  const label = document.createElement('label');
  label.className = 'today-tick';
  const tick = document.createElement('input');
  tick.type = 'checkbox';
  tick.dataset.stopId = stopId;
  tick.dataset.testid = 'today-tick';
  const text = document.createElement('span');
  text.className = 'today-stop-text';
  const meta = createTextSpan('today-stop-meta', '');
  meta.dataset.testid = 'today-stop-meta';
  text.append(createTextSpan('today-stop-name', place), ' ', meta);
  label.append(tick, text);
  return label;
}

function createSkip({ stopId, place }) {
  const skip = document.createElement('button');
  skip.type = 'button';
  skip.className = 'btn btn-secondary today-btn today-skip';
  skip.dataset.stopId = stopId;
  skip.dataset.testid = 'today-skip';
  skip.textContent = t('today.skip');
  skip.setAttribute('aria-label', t('today.skipAria', { place }));
  return skip;
}

/** @param {TodayStop} stop */
function metaOf({ state, arriveMinute }) {
  if (state === 'skipped') return t('trip.skipped');
  return arriveMinute === undefined ? '' : t('today.arrival', { time: formatClock(arriveMinute) });
}

/** @param {{ stop: TodayStop, dayId: string }} drawn */
function stopItem({ stop, dayId }) {
  const { stopId, state } = stop;
  const about = { stopId, place: placeName(stop) };
  return {
    key: stopId,
    look: about,
    create() {
      const row = document.createElement('li');
      row.dataset.testid = 'today-stop';
      row.append(createTick(about), createSkip(about));
      return row;
    },
    update(row) {
      row.className = `today-stop today-stop-${state}`;
      Object.assign(row.dataset, { dayId, place: about.place });
      row.querySelector('input').checked = state === 'done';
      row.querySelector('.today-stop-meta').textContent = metaOf(stop);
      setVisible(row.querySelector('button'), state === 'open');
    },
  };
}

/** @param {import('./todayPanel.js').Shown} shown */
export function showStops({ today: { stops, dayId } }) {
  setVisible(todayStops, stops.length > 0);
  showItems(
    todayStops,
    stops.map((stop) => stopItem({ stop, dayId })),
  );
}

function tick({ target }) {
  const { place } = target.closest('li').dataset;
  const { stopId } = target.dataset;
  if (target.checked) {
    applyChange(tickStop(trip(), { stopId }), { label: t('trip.did.ticked', { place }) });
  } else {
    applyChange(untickStop(trip(), { stopId }), { label: t('trip.did.unticked', { place }) });
  }
}

function skip({ target }) {
  const button = target.closest('button');
  if (!button) return;
  const row = button.closest('li');
  const { dayId, place } = row.dataset;
  const { stopId } = button.dataset;
  applyWithUndo(skipStops(trip(), { dayId, stopIds: [stopId] }), {
    label: t('trip.did.stopSkipped', { place }),
  });
  // The button is gone; the row stays.
  row.querySelector('input').focus({ preventScroll: true });
}

/** Once, when Today is loaded. */
export function setupStops() {
  todayStops.addEventListener('change', tick);
  todayStops.addEventListener('click', skip);
}
