// What the menu of a stop does.
import { changeStop, moveStop, removeStop, stopToIdeas } from '../lib/tripChanges.js';
import { activeDays, dayNumbers } from '../lib/tripDays.js';
import { dayNames } from '../lib/tripNames.js';
import * as i18n from './i18n.js';
import { askChoice } from './tripChoice.js';
import { choicesWith, minutesLabel } from './tripElements.js';
import { moveStopTo } from './tripMoves.js';
import { placeIn } from './tripPlaces.js';
import { selectInTrip } from './tripSelection.js';
import { trip } from './tripStore.js';
import { applyWithUndo } from './tripNotice.js';
import { applyChange } from './tripTalk.js';

const t = i18n.t;

const VISIT_MINUTES = [0, 15, 30, 45, 60, 90, 120, 180, 240];

/** The day a stop is in, and its place there; none once it is gone. @param {string} stopId */
export function findStop(stopId) {
  const day = trip()?.days.find(({ stops }) => stops.some(({ id }) => id === stopId));
  const index = day ? day.stops.findIndex(({ id }) => id === stopId) : -1;
  return { day, index, stop: day?.stops[index] };
}

const step = (stopId, by) => moveStopTo({ stopId, index: findStop(stopId).index + by });

/** `unset` what does not apply any more. */
const change = (stopId, { changes = {}, unset = [] }) =>
  applyChange(changeStop(trip(), { stopId, changes, unset }), { label: t('trip.did.stopChanged') });

function toggleThrough(stopId) {
  const { through } = findStop(stopId).stop;
  if (through) change(stopId, { unset: ['through'] });
  else change(stopId, { changes: { through: true }, unset: ['visitMinutes'] });
}

function toggleFilledUp(stopId) {
  const { filledUp } = findStop(stopId).stop;
  change(stopId, filledUp ? { unset: ['filledUp'] } : { changes: { filledUp: true } });
}

async function askForVisit(stopId) {
  const { visitMinutes = 0, name } = findStop(stopId).stop;
  const answer = await askChoice({
    title: t('trip.stopStay'),
    message: name,
    choices: choicesWith(VISIT_MINUTES, visitMinutes).map((minutes) => ({
      value: String(minutes),
      label: minutesLabel(minutes),
      isCurrent: minutes === visitMinutes,
    })),
  });
  const minutes = Number(answer);
  if (answer === '' || !findStop(stopId).stop || minutes === visitMinutes) return;
  if (minutes === 0) change(stopId, { unset: ['visitMinutes'] });
  else change(stopId, { changes: { visitMinutes: minutes }, unset: ['through'] });
}

/**
 * Asks for a day to put a stop into: also one of rest, or that has no end yet.
 *
 * @param {{ message?: string, besidesId?: string }} [question] `besidesId` is not offered
 * @returns {Promise<string>}
 */
export function askForDay({ message = '', besidesId = '' } = {}) {
  const [numbers, names] = [dayNumbers(trip()), dayNames(trip())];
  return askChoice({
    title: t('trip.whichDay'),
    message,
    choices: activeDays(trip())
      .filter(({ id }) => id !== besidesId)
      .map(({ id }) => ({
        value: id,
        label: t('trip.day', { number: numbers.get(id) }),
        meta: names.get(id),
      })),
  });
}

async function moveToDay(stopId) {
  const toDayId = await askForDay({ besidesId: findStop(stopId).day.id });
  const { stop } = findStop(stopId);
  if (!toDayId || !stop) return;
  const operation = moveStop(trip(), { stopId, toDayId, index: placeIn(toDayId, stop) });
  if (applyChange(operation, { label: t('trip.did.stopMoved') })) {
    selectInTrip({ dayId: toDayId, stopId });
  }
}

/** @type {Record<string, (stopId: string) => unknown>} */
export const STOP_ACTIONS = {
  earlier: (stopId) => step(stopId, -1),
  later: (stopId) => step(stopId, 1),
  visit: askForVisit,
  through: toggleThrough,
  filledUp: toggleFilledUp,
  toDay: moveToDay,
  toIdeas: (stopId) =>
    applyWithUndo(stopToIdeas(trip(), { stopId }), { label: t('trip.did.stopMoved') }),
  remove: (stopId) =>
    applyWithUndo(removeStop(trip(), { stopId }), { label: t('trip.did.stopRemoved') }),
};
