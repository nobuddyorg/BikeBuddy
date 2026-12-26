// Sleeping elsewhere, from wherever it is asked for, and what the rider hears of it: how the days beside
// change, that an old booking is still to cancel, and Undo.
import {
  chosenNights,
  createNightWords,
  moveNight,
  nightChanges,
  nightOf,
} from '../lib/nightMoves.js';
import { chooseAlternative, editStay, setEnd } from '../lib/tripChanges.js';
import { dayDates, dayNumbers, nightsAt, runDayIds, stayIdOf } from '../lib/tripDays.js';
import { tripBody } from '../lib/tripOperations.js';
import { formatDay } from '../lib/tripWords.js';
import * as i18n from './i18n.js';
import { TOURS_CHANGED, TRIP_CHANGED, whenAnnounced } from './events.js';
import { lookUpPlaces } from './plannerRequests.js';
import { toast } from './toast.js';
import { askChoice } from './tripChoice.js';
import { tripDays } from './tripDom.js';
import { selectedInTrip, selectInTrip } from './tripSelection.js';
import { change, trip, undo } from './tripStore.js';
import { applyChange, say, sayRefusal } from './tripTalk.js';

const t = i18n.t;

// Longer than other notices with Undo: it says up to three things.
const NOTICE_MS = 9000;

const contents = () => JSON.stringify(trip() && tripBody(trip()));

// The notice on screen, and the trip its Undo is about.
let takeNoticeAway = () => {};
let noticed = '';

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

function takeBack() {
  const { refused, label } = undo();
  if (refused) sayRefusal(refused);
  else say(t('trip.undone', { change: label }));
}

/** @param {{ sentences: string[], left?: import('../lib/tripDays.js').Stay }} news `left` is the hotel as it was before */
function showNotice({ sentences, left }) {
  const isToCancel = left?.status === 'booked' && stayOf(left.id)?.status === 'toCancel';
  takeNoticeAway();
  noticed = contents();
  takeNoticeAway = toast(
    [
      ...sentences.map((sentence) => `${sentence}.`),
      ...(isToCancel ? [t('stay.oldBooking')] : []),
    ].join(' '),
    {
      type: 'success',
      durationMs: NOTICE_MS,
      action: { label: t('toast.undo'), onClick: takeBack },
    },
  );
}

// Its Undo would take back something else once the trip has gone on, or is closed.
function forgetOldNotice() {
  if (contents() !== noticed) takeNoticeAway();
}
whenAnnounced(TRIP_CHANGED, forgetOldNotice);
whenAnnounced(TOURS_CHANGED, forgetOldNotice);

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
  tripDays.querySelector(`[data-action="move-night"][data-day-id="${dayId}"]`)?.focus();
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

/** @param {{ dayId: string, scope: string, place: { lat: number, lon: number }, operation: object, label: string, group?: string }} move */
function applyMove({ dayId, scope, place, operation, ...step }) {
  const left = nightStay(dayId);
  const sentences = changesAt(nightOf(trip(), chosenNights(trip(), { dayId, scope })), place);
  if (!applyChange(operation, step)) return false;
  followSelection({ dayId, left });
  showNotice({ sentences: sentences.length > 0 ? sentences : [step.label], left });
  return true;
}

/** What is there, for a night that was only pointed at; it stays without a name if nobody knows. */
async function nameStay(stayId, { step, at }) {
  const { answer } = await lookUpPlaces({ at });
  const [found] = answer?.places ?? [];
  const stay = trip()?.stays.find(({ id }) => id === stayId);
  if (!found || !stay || stay.name || stay.lat !== at.lat || stay.lon !== at.lon) return;
  const isNews = contents() === noticed;
  change(
    editStay(trip(), {
      ...{ stayId, newStayId: stayId },
      changes: { name: found.name, address: found.detail },
    }),
    step,
  );
  if (isNews) noticed = contents();
}

/**
 * Sleeps after this day at a place that was found, dragged to or tapped on the map: at once, also with a
 * booking, and with Undo. Only several nights in a row ask which ones are meant.
 *
 * @param {{ dayId: string, place: import('../lib/nightMoves.js').FoundPlace }} move without a name, the
 *   place is looked up
 * @returns {Promise<boolean>} whether it was done
 */
export async function moveNightTo({ dayId, place }) {
  const scope = await askScope(dayId);
  if (!scope || !trip()) return false;
  const newStayId = crypto.randomUUID();
  const step = {
    label: t(nightStay(dayId) ? 'trip.did.nightMoved' : 'trip.did.nightChosen'),
    // With the name that is still looked up, it is one step for Undo.
    group: `night:${newStayId}`,
  };
  const operation = moveNight(trip(), { dayId, place, scope, newStayId });
  if (!applyMove({ dayId, scope, place, operation, ...step })) return false;
  const { id: stayId, name } = nightStay(dayId);
  const { lat, lon } = place;
  if (!name) nameStay(stayId, { step, at: { lat, lon } });
  return true;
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
  showNotice({ sentences: [label], left });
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
