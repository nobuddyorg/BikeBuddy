// What an open trip says of itself: its name, dates and sums, how far it is ridden, and the button that takes a change back.
import { formatDistance, formatDuration } from '../lib/format.js';
import { addDays } from '../lib/localDates.js';
import { timeOf } from '../lib/ridden.js';
import { setStartDate } from '../lib/tripChanges.js';
import { activeDays } from '../lib/tripDays.js';
import { sumOfFigures } from '../lib/tripFigures.js';
import { formatTripDates } from '../lib/tripSummaries.js';
import * as i18n from './i18n.js';
import { currentOpenModal } from './modal.js';
import { hideElement, setVisible, showElement } from './dom.js';
import * as dom from './tripDom.js';
import { createFigure } from './figureList.js';
import { localToday } from './localToday.js';
import { progressOf } from './plannedVsRidden.js';
import { renderProgress } from './progressLine.js';
import { isUndoShortcut } from '../lib/shortcuts.js';
import { takeBack } from './tripNotice.js';
import { applyChange, say } from './tripTalk.js';
import { openDateDialog } from './tripForms.js';
import { trip, undoLabel } from './tripStore.js';

const t = i18n.t;

const TEXT_FIELD = 'textarea, select, input:not([type="checkbox"], [type="range"], [type="radio"])';

/** Only the name, known from the list before the rest is loaded. @param {string} name */
export function renderName(name) {
  dom.tripTitle.textContent = name;
  // Two lines at most are shown.
  dom.tripTitle.title = name;
}

/** @param {import('./tripKnown.js').Known} known */
function figuresOf({ figures, numbers }) {
  const locale = i18n.intlLocale();
  const { distanceKm, durationSeconds, isEstimate } = sumOfFigures(figures.values());
  const said = (value) => (isEstimate ? t('trip.about', { value }) : value);
  return [
    { text: t('collection.days', { count: numbers.size }) },
    distanceKm > 0 && {
      text: said(formatDistance(distanceKm, locale)),
      name: t('detail.distance'),
    },
    distanceKm > 0 && {
      text: said(t('trip.riding', { duration: formatDuration(durationSeconds, locale) })),
    },
  ].filter(Boolean);
}

function renderDates() {
  const { startDate } = trip();
  showElement(dom.tripDates);
  setVisible(dom.tripEarlierButton, startDate !== undefined);
  setVisible(dom.tripLaterButton, startDate !== undefined);
  dom.tripDateButton.textContent = startDate
    ? formatTripDates({ startDate, dayCount: activeDays(trip()).length }, i18n.intlLocale())
    : t('trip.setDate');
}

function renderUndo() {
  const label = undoLabel();
  const text = label ? t('trip.undoStep', { change: label }) : t('toast.undo');
  dom.undoTripButton.disabled = label === '';
  dom.undoTripButton.title = text;
  dom.undoTripButton.setAttribute('aria-label', text);
}

/** @param {import('./tripKnown.js').Known} known */
export function renderHead(known) {
  const { name, description, startDate } = trip();
  renderName(name);
  renderDates();
  renderUndo();
  dom.tripFigures.replaceChildren(...figuresOf(known).map(createFigure));
  renderProgress(dom.tripProgress, {
    progress: progressOf(known),
    time: timeOf({ startDate, dayCount: activeDays(trip()).length }, localToday()),
  });
  dom.tripDescription.textContent = description;
}

export function clearHead() {
  [dom.tripDates, dom.tripProgress].forEach(hideElement);
  dom.tripFigures.replaceChildren();
  dom.tripDescription.textContent = '';
  dom.undoTripButton.disabled = true;
  say('');
}

function moveStart(count) {
  const { startDate } = trip();
  applyChange(setStartDate(trip(), { date: addDays(startDate, count) }), {
    label: t('trip.did.date'),
    group: 'date',
  });
  say(dom.tripDateButton.textContent);
}

// A notice with its own Undo is newer than any change in the panel, and has used the keys already.
function undoByKey(event) {
  if (!isUndoShortcut(event) || event.defaultPrevented || currentOpenModal()) return;
  if (dom.undoTripButton.disabled || event.target.matches(TEXT_FIELD)) return;
  event.preventDefault();
  takeBack();
}

export function setupHead() {
  dom.undoTripButton.addEventListener('click', takeBack);
  dom.tripEarlierButton.addEventListener('click', () => moveStart(-1));
  dom.tripLaterButton.addEventListener('click', () => moveStart(1));
  dom.tripDateButton.addEventListener('click', openDateDialog);
  document.addEventListener('keydown', undoByKey);
}
