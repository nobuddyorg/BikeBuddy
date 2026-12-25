// What an open trip says of itself: its name, dates and sums, and the button that takes a change back.
import { formatDistance, formatDuration } from '../lib/format.js';
import { addDays } from '../lib/localDates.js';
import { setStartDate } from '../lib/tripChanges.js';
import { dayFigures, sumOfFigures } from '../lib/tripFigures.js';
import { formatTripDates } from '../lib/tripSummaries.js';
import * as i18n from './i18n.js';
import { currentOpenModal } from './modal.js';
import { hideElement, setVisible, showElement } from './dom.js';
import * as dom from './tripDom.js';
import { createFigure } from './figureList.js';
import { isUndoShortcut } from '../lib/shortcuts.js';
import { applyChange, say, sayRefusal } from './tripTalk.js';
import { openDateDialog } from './tripForms.js';
import { routes, trip, undo, undoLabel } from './tripStore.js';

const t = i18n.t;

const TEXT_FIELD = 'textarea, select, input:not([type="checkbox"], [type="range"], [type="radio"])';

/** Only the name, known from the list before the rest is loaded. @param {string} name */
export function renderName(name) {
  dom.tripTitle.textContent = name;
}

function figuresOf() {
  const locale = i18n.intlLocale();
  const { days } = trip();
  const { distanceKm, durationSeconds, isEstimate } = sumOfFigures(
    dayFigures(trip(), routes()).values(),
  );
  const said = (value) => (isEstimate ? t('trip.about', { value }) : value);
  return [
    { text: t('collection.days', { count: days.length }) },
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
  const { startDate, days } = trip();
  showElement(dom.tripDates);
  setVisible(dom.tripEarlierButton, startDate !== undefined);
  setVisible(dom.tripLaterButton, startDate !== undefined);
  dom.tripDateButton.textContent = startDate
    ? formatTripDates({ startDate, dayCount: days.length }, i18n.intlLocale())
    : t('trip.setDate');
}

function renderUndo() {
  const label = undoLabel();
  const text = label ? t('trip.undoStep', { change: label }) : t('toast.undo');
  dom.undoTripButton.disabled = label === '';
  dom.undoTripButton.title = text;
  dom.undoTripButton.setAttribute('aria-label', text);
}

export function renderHead() {
  const { name, description } = trip();
  renderName(name);
  renderDates();
  renderUndo();
  dom.tripFigures.replaceChildren(...figuresOf().map(createFigure));
  dom.tripDescription.textContent = description;
}

export function clearHead() {
  hideElement(dom.tripDates);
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

function takeBack() {
  const { refused, label } = undo();
  if (refused) sayRefusal(refused);
  else say(t('trip.undone', { change: label }));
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
