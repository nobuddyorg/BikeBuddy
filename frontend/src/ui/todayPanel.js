// Today: the next stop in large type, the two big buttons, the hotel and the ticks. What else there is lies
// one tap deeper, each in a module of its own.
import { formatDay } from '../lib/format.js';
import { putStopsBack, skipStops } from '../lib/tripChanges.js';
import { isUnderWay, scheduleNow } from '../lib/todayView.js';
import * as i18n from './i18n.js';
import { hideElement, setVisible, showElement } from './dom.js';
import { onceAtATime } from './dialogTalk.js';
import { setupEmergency } from './emergencyCard.js';
import { showItems } from './keyedList.js';
import { setupNavigation, showNavigation } from './navigate.js';
import { accuracyText, digitsOf, findPosition, forgetPosition } from './position.js';
import { offerTelling, setupTelling } from './tellSomeone.js';
import { openNote } from './quickNote.js';
import * as dom from './todayDom.js';
import { hotelOf, showHotel } from './todayHotel.js';
import { showNext } from './todayNext.js';
import { setupStops, showStops } from './todayStops.js';
import { goRound, closureNotes } from './tripClosures.js';
import { DAY_ACTIONS } from './tripDayActions.js';
import { dayAdvice, leaveAt } from './tripDayAdvice.js';
import { weatherNotes } from './tripDayWeather.js';
import { applyWithUndo } from './tripNotice.js';
import { trip } from './tripStore.js';
import { applyChange } from './tripTalk.js';
import { choosePhotos } from './waitingPhotos.js';

const t = i18n.t;

/** @typedef {{ today: import('../lib/todayView.js').Today, known: import('./tripKnown.js').Known }} Shown */

/** @type {Shown} */
let shown;

/** @param {import('../lib/todayView.js').Today} today */
function messagesOf({ phase, startsInDays, isEndOpen, isLastDay, count }) {
  if (phase === 'before') return [t('today.startsIn', { count: startsInDays })];
  if (phase === 'over') return [t('today.over')];
  return [
    phase === 'rest' && t('today.rest'),
    isEndOpen && t('today.openNight'),
    isLastDay && count > 1 && t('today.lastDay'),
  ].filter(Boolean);
}

function showHead({ today, known: { dates, names } }) {
  const { dayId, number, count } = today;
  const isShown = isUnderWay(today);
  dom.todayTitle.textContent = isShown ? t('today.title', { number, count }) : t('today.open');
  dom.todayDay.textContent = [formatDay(dates.get(dayId), i18n.intlLocale()), names.get(dayId)]
    .filter(Boolean)
    .join(' · ');
  setVisible(dom.todayDay, isShown);
  const messages = messagesOf(today);
  dom.todayMessage.textContent = messages.join(' ');
  setVisible(dom.todayMessage, messages.length > 0);
}

const idsOf = (stops, wanted) =>
  stops.filter(({ state }) => state === wanted).map(({ stopId }) => stopId);

function showSkipping({ today: { stops, end } }) {
  const isHotel = hotelOf(shown) !== undefined;
  dom.straightToEndButton.textContent = t(
    isHotel ? 'today.straightToHotel' : 'today.straightToEnd',
  );
  setVisible(dom.straightToEndButton, end !== undefined && idsOf(stops, 'open').length > 0);
  setVisible(dom.putStopsBackButton, idsOf(stops, 'skipped').length > 0);
}

/** With the times of today as they are now, which the rain on the way depends on. */
function knownNow() {
  const { today, known } = shown;
  const { dayId } = today;
  const schedule = known.schedules.get(dayId);
  if (!schedule) return known;
  return { ...known, schedules: new Map(known.schedules).set(dayId, scheduleNow(today, schedule)) };
}

function notesNow() {
  const { today, known } = shown;
  const { phase, dayId, stops } = today;
  if (phase !== 'riding') return [];
  const reading = known.readings.get(dayId);
  // The plan has no times for a way over fewer stops.
  const isWholeWay = stops.every(({ state }) => state !== 'skipped');
  const onTheWay = isWholeWay ? knownNow() : known;
  return [
    ...(isWholeWay ? dayAdvice(reading, onTheWay) : []),
    ...weatherNotes(reading, onTheWay),
    ...closureNotes(reading, known),
  ];
}

/** Rain on the way, what else to be warned of, and closed roads. */
function showWarnings() {
  const notes = notesNow();
  setVisible(dom.todayWarnings, notes.length > 0);
  showItems(
    dom.todayWarnings,
    notes.map(({ key, look, create }) => ({
      key,
      look,
      create() {
        const row = document.createElement('li');
        row.append(create());
        return row;
      },
    })),
  );
}

function showMore({ today }) {
  const isShown = isUnderWay(today);
  for (const button of [dom.noteButton, dom.photoButton]) setVisible(button, isShown);
  setVisible(dom.endHereButton, isShown && !today.isLastDay);
}

/** @param {Shown} next */
export function showToday(next) {
  shown = next;
  showHead(shown);
  showNext(shown);
  showNavigation(shown);
  showSkipping(shown);
  showHotel(shown);
  showStops(shown);
  showWarnings();
  offerTelling(shown);
  showMore(shown);
  showElement(dom.today);
}

/** The rider's position is known only while Today is shown. */
export function leavePosition() {
  forgetPosition();
  dom.todayPosition.textContent = '';
  showElement(dom.positionHint);
}

async function findRider() {
  dom.todayPosition.textContent = t('position.finding');
  const { position, problem } = await findPosition();
  dom.todayPosition.textContent = position
    ? `${digitsOf(position)} · ${accuracyText(position)}`
    : problem;
  if (position) hideElement(dom.positionHint);
}

function goStraight() {
  const { dayId, stops } = shown.today;
  applyWithUndo(skipStops(trip(), { dayId, stopIds: idsOf(stops, 'open') }), {
    label: t('trip.did.straightToEnd'),
  });
  dom.todayTitle.focus({ preventScroll: true });
}

function putBack() {
  const { dayId, stops } = shown.today;
  applyChange(putStopsBack(trip(), { dayId, stopIds: idsOf(stops, 'skipped') }), {
    label: t('trip.did.stopsBack'),
  });
  dom.todayTitle.focus({ preventScroll: true });
}

function endHere() {
  DAY_ACTIONS.endHere(shown.today.dayId);
  dom.todayTitle.focus({ preventScroll: true });
}

const WARNING_ACTIONS = { 'go-round': goRound, 'leave-at': leaveAt };

/** Once, when it is loaded (screens.js). */
export function setup() {
  setupNavigation();
  setupEmergency();
  setupTelling();
  setupStops();
  dom.straightToEndButton.addEventListener('click', goStraight);
  dom.putStopsBackButton.addEventListener('click', putBack);
  dom.todayWarnings.addEventListener('click', ({ target }) => {
    const button = target.closest('[data-action]');
    if (button) WARNING_ACTIONS[button.dataset.action](button);
  });
  dom.findPositionButton.addEventListener('click', onceAtATime(dom.findPositionButton, findRider));
  dom.noteButton.addEventListener('click', () => openNote({ dayId: shown.today.dayId }));
  dom.photoButton.addEventListener('click', () => choosePhotos({ dayId: shown.today.dayId }));
  dom.endHereButton.addEventListener('click', endHere);
}
