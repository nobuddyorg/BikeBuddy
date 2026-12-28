// Sleeping elsewhere, from wherever it is asked for, and what the rider hears of it: how the days beside
// change, that an old booking is still to cancel, and Undo.
import {
  chosenNights,
  createNightWords,
  moveNight,
  nightChanges,
  nightOf,
} from '../lib/nightMoves.js';
import { splitDay } from '../lib/tripBlocks.js';
import { chooseAlternative, setEnd } from '../lib/tripChanges.js';
import {
  dayDates,
  dayNumbers,
  isBeforeTheEnd,
  nightsAt,
  runDayIds,
  stayIdOf,
} from '../lib/tripDays.js';
import { formatDay } from '../lib/format.js';
import * as i18n from './i18n.js';
import { askChoice } from './tripChoice.js';
import { tripDays } from './tripDom.js';
import { showUndoNotice } from './tripNotice.js';
import { selectedInTrip, selectInTrip } from './tripSelection.js';
import { trip } from './tripStore.js';
import { applyChange } from './tripTalk.js';

const t = i18n.t;

// Longer than other notices with Undo: it says up to three things.
const NOTICE_MS = 9000;

/** What the days beside a night get out of a place, "Day 1: about +12 km". @param {import('../lib/nightMoves.js').Night} night @param {{ lat: number, lon: number }} place */
export const changesAt = (night, place) =>
  createNightWords({ translate: t, locale: i18n.intlLocale() })(trip(), nightChanges(night, place));

/** "Day 2 · Fri 4 Jun", as far as it has a date. @param {string} dayId */
export function dayText(dayId) {
  const date = dayDates(trip()).get(dayId);
  const day = t('trip.day', { number: dayNumbers(trip()).get(dayId) });
  return date ? `${day} · ${formatDay(date, i18n.intlLocale())}` : day;
}

const stayOf = (stayId) => trip().stays.find(({ id }) => id === stayId);
const nightStay = (dayId) =>
  stayOf(
    trip()
      .days.filter(({ id }) => id === dayId)
      .map(stayIdOf)[0],
  );

/** @param {{ sentences: string[], label: string, left?: import('../lib/tripDays.js').Stay }} news `left` is the hotel as it was before */
function showNotice({ sentences, label, left }) {
  const isToCancel = left?.status === 'booked' && stayOf(left.id)?.status === 'toCancel';
  const texts = [
    ...sentences.map((sentence) => `${sentence}.`),
    ...(isToCancel ? [t('stay.oldBooking')] : []),
  ];
  showUndoNotice(texts.join(' '), { label, type: 'success', durationMs: NOTICE_MS });
}

/** The hotel that was selected in the list and on the map has another one in its place. */
function followSelection({ dayId, left }) {
  const { stayId, dayId: selectedDayId } = selectedInTrip();
  if (!left || stayId !== left.id) return;
  selectInTrip({ dayId: selectedDayId, stayId: nightStay(dayId)?.id ?? '' });
}

/** The rows are drawn anew, so the button that opened a dialog may be gone. @param {string} dayId */
export function focusNight(dayId) {
  // What was hidden or removed keeps the focus for a moment; it has no such parent, nor has the body.
  if (document.activeElement?.offsetParent) return;
  // A hotel has its buttons only while it is selected.
  const [button] = ['move-night', 'select-stay'].flatMap(
    (action) => tripDays.querySelector(`[data-action="${action}"][data-day-id="${dayId}"]`) ?? [],
  );
  button?.focus();
}

/** All nights in a row, or only this one? @param {string} dayId @returns {Promise<string>} '' for neither */
async function askScope(dayId) {
  const count = runDayIds(trip(), dayId).length;
  if (count === 1) return 'one';
  return askChoice({
    title: t('stay.whichNights'),
    message: [dayText(dayId), nightStay(dayId)?.name].filter(Boolean).join(' · '),
    choices: [
      { value: 'run', label: t('stay.allNights', { count }) },
      { value: 'one', label: t('stay.thisNight') },
    ],
  });
}

/** @param {{ dayId: string, scope: string, place: { lat: number, lon: number }, operation: object, label: string }} move */
function applyMove({ dayId, scope, place, operation, label }) {
  const left = nightStay(dayId);
  const sentences = changesAt(nightOf(trip(), chosenNights(trip(), { dayId, scope })), place);
  if (!applyChange(operation, { label })) return false;
  followSelection({ dayId, left });
  showNotice({ sentences: sentences.length > 0 ? sentences : [label], label, left });
  return true;
}

/**
 * Sleeps after this day at a place that was found, dragged to or tapped on the map: at once, also with a
 * booking, and with Undo. Only several nights in a row ask which ones are meant.
 *
 * @param {{ dayId: string, place: import('../lib/nightMoves.js').FoundPlace }} move without a name, the
 *   place is looked up later (tripNaming.js)
 * @returns {Promise<boolean>} whether it was done
 */
export async function moveNightTo({ dayId, place }) {
  const scope = await askScope(dayId);
  if (!scope || !trip()) return false;
  const newStayId = crypto.randomUUID();
  const label = t(nightStay(dayId) ? 'trip.did.nightMoved' : 'trip.did.nightChosen');
  const operation = moveNight(trip(), { dayId, place, scope, newStayId });
  return applyMove({ dayId, scope, place, operation, label });
}

/** What is still ahead goes to a new day. @param {Parameters<typeof sleepOnTheWay>[0]} night */
function endDayAt({ dayId, leg, place }) {
  const { stops } = trip().days.find(({ id }) => id === dayId);
  const operation = splitDay(trip(), {
    dayId,
    at: { beforeId: stops[leg]?.id ?? '', place },
    newDayId: crypto.randomUUID(),
    newStayId: crypto.randomUUID(),
  });
  const number = dayNumbers(trip()).get(dayId);
  const label = t('trip.did.daySplit', { number });
  if (!applyChange(operation, { label })) return false;
  const sentences = [t('nearby.dayEnds', { number, name: place.name, next: number + 1 })];
  showNotice({ sentences, label });
  return true;
}

/**
 * Makes a place on the way of a day the place where it ends.
 *
 * @param {{ dayId: string, leg: number, place: import('../lib/nightMoves.js').FoundPlace }} night `leg`
 *   counts the stops of the day before it
 * @returns {Promise<boolean>} whether it was done
 */
export async function sleepOnTheWay({ dayId, leg, place }) {
  if (isBeforeTheEnd(trip(), { dayId, leg })) return endDayAt({ dayId, leg, place });
  return moveNightTo({ dayId, place });
}

/** Ends the day back at the start. @param {string} dayId @returns {Promise<boolean>} */
export async function sleepAtStart(dayId) {
  const scope = await askScope(dayId);
  if (!scope || !trip()) return false;
  const operation = setEnd(trip(), { dayId, scope, end: { kind: 'start' } });
  const { start: place } = trip();
  return applyMove({ dayId, scope, place, operation, label: t('trip.did.nightMoved') });
}

/** Leaves open where to sleep. @param {string} dayId @returns {Promise<boolean>} */
export async function leaveNightOpen(dayId) {
  const scope = await askScope(dayId);
  if (!scope || !trip()) return false;
  const left = nightStay(dayId);
  const label = t('trip.did.nightOpen');
  if (!applyChange(setEnd(trip(), { dayId, scope, end: { kind: 'open' } }), { label }))
    return false;
  showNotice({ sentences: [label], label, left });
  return true;
}

/** Sleeps at an alternative instead, for all its nights in a row. @param {string} stayId */
export function takeAlternative(stayId) {
  const { alternativeTo, lat, lon } = stayOf(stayId);
  const [run] = nightsAt(trip()).filter((nights) => nights.stayId === alternativeTo);
  if (!run) return false;
  const operation = chooseAlternative(trip(), { stayId });
  const label = t('trip.did.nightMoved');
  return applyMove({ dayId: run.dayIds[0], scope: 'run', place: { lat, lon }, operation, label });
}
