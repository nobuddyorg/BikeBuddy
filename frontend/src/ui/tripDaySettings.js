// What the fields inside the card of a day set.
import { setDaySettings } from '../lib/tripBlocks.js';
import { dayNumbers } from '../lib/tripDays.js';
import * as i18n from './i18n.js';
import { ROAD_FIELDS } from './tripRoads.js';
import { trip } from './tripStore.js';
import { applyWithUndo } from './tripNotice.js';
import { applyChange } from './tripTalk.js';

const t = i18n.t;

const didDay = (dayId) => t('trip.did.daySettings', { number: dayNumbers(trip()).get(dayId) });

/** @param {string} dayId @param {Parameters<typeof setDaySettings>[1]['settings']} settings @param {string} [group] */
const setDay = (dayId, settings, group = '') =>
  applyChange(setDaySettings(trip(), { dayId, settings }), { label: didDay(dayId), group });

/** Minutes after midnight. @param {string} clock '09:30' */
export function minuteOf(clock) {
  const [hours, minutes] = clock.split(':').map(Number);
  return hours * 60 + minutes;
}

const VALUES = {
  departMinute: ({ value }) => minuteOf(value),
  breakMinutes: ({ value }) => Number(value),
  motorwayKm: ({ value }) => Number(value),
  motorwayAt: ({ value }) => value,
  curvy: ({ checked }) => checked,
  avoidTolls: ({ checked }) => checked,
  avoidFerries: ({ checked }) => checked,
};

/** @param {HTMLInputElement | HTMLSelectElement} input with the `data-field` and the `data-day-id` it is for */
export function setFromField(input) {
  const { field, dayId } = input.dataset;
  // A time that is being typed is empty in between.
  if (input.value === '') return;
  const value = VALUES[field](input);
  const day = trip().days.find(({ id }) => id === dayId);
  if (day[field] === value) return;
  setDay(dayId, { [field]: value }, `${field}:${dayId}`);
}

/** @param {string} dayId @param {string} note */
export const writeNote = (dayId, note) => setDay(dayId, { note });

/** @param {string} dayId @param {number} breakMinutes */
export const planBreaks = (dayId, breakMinutes) => setDay(dayId, { breakMinutes });

export const roadsAsTrip = (dayId) =>
  setDay(dayId, Object.fromEntries(ROAD_FIELDS.map((field) => [field, undefined])));

export const openRoads = (dayId) =>
  applyWithUndo(setDaySettings(trip(), { dayId, settings: { avoid: undefined } }), {
    label: t('trip.did.closures'),
  });

/** On for a day that is not, and off again. @param {string} dayId @param {'transfer' | 'optional'} flag */
export function toggleDay(dayId, flag) {
  const day = trip().days.find(({ id }) => id === dayId);
  setDay(dayId, { [flag]: day[flag] ? undefined : true });
}
