// @ts-check

import { stayIdOf } from './tripDays.js';
import { plannedLines } from './tripCostLines.js';
import { EMPTY_HELPERS } from './tripHelperOperations.js';
import { CARD_FIELDS, proposed, tripBody } from './tripOperations.js';
import { without } from './tripParts.js';
import { ROAD_FIELDS } from './tripRoadOperations.js';

/** @typedef {import('./tripParts.js').Trip} Trip */
/** @typedef {import('./tripParts.js').Day} Day */
/** @typedef {import('./tripParts.js').Stop} Stop */
/** @typedef {import('./tripDays.js').Stay} Stay */

/** What belongs to a booking, and not to the hotel. */
const BOOKING_FIELDS = ['bookedFrom', 'bookedNights', 'price'];

/** @param {Day} day @param {() => string} newId @returns {Day} */
function copiedDay(day, newId) {
  const copied = (/** @type {Stop[]} */ stops) => stops.map((stop) => ({ ...stop, id: newId() }));
  return {
    ...without(day, ROAD_FIELDS),
    id: newId(),
    stops: copied(day.stops),
    ...(day.planB && { planB: { ...day.planB, stops: copied(day.planB.stops) } }),
  };
}

/**
 * Rides the same stops once more on the day after, to the same place: a loop where the day ends at a
 * stay.
 *
 * @param {Trip} trip @param {{ dayId: string, newId: () => string }} copy
 */
export function duplicateDay(trip, { dayId, newId }) {
  const day = trip.days.find(({ id }) => id === dayId);
  if (!day) return { refused: 'gone' };
  return proposed(trip, {
    kind: 'insertDays',
    afterDayId: dayId,
    days: [copiedDay(day, newId)],
    stays: [],
  });
}

/** @template {{ id: string }} T @param {T[]} items @param {() => string} newId */
const renamed = (items, newId) => items.map((item) => ({ ...item, id: newId() }));

/** To pack again, and nothing paid yet; the papers belong to the first trip. @param {Trip} trip @param {() => string} newId */
const copiedHelpers = ({ list, costs }, newId) => ({
  ...(list && { list: renamed(list, newId).map((item) => without(item, ['done'])) }),
  ...(costs && { costs: { ...costs, lines: renamed(plannedLines(costs.lines), newId) } }),
});

/**
 * A trip of its own to begin another one from: without dates, bookings and papers, and without the
 * stays that were cancelled.
 *
 * @param {Trip} trip @param {{ id: string, name: string, newId: () => string }} copy
 */
export function copyTrip(trip, { id, name, newId }) {
  const slept = trip.days.map(stayIdOf);
  const kept = trip.stays.filter(
    (stay) => slept.includes(stay.id) || ['idea', 'booked'].includes(stay.status),
  );
  const newIds = new Map(kept.map((stay) => [stay.id, newId()]));
  const alternativeTo = (/** @type {Stay} */ stay) => newIds.get(String(stay.alternativeTo));
  const stays = kept.map((stay) => ({
    ...without(stay, [...BOOKING_FIELDS, 'alternativeTo']),
    id: newIds.get(stay.id),
    status: 'idea',
    ...(alternativeTo(stay) && { alternativeTo: alternativeTo(stay) }),
  }));
  const days = trip.days.map((day) => ({
    ...copiedDay(day, newId),
    end: stayIdOf(day) ? { kind: 'stay', stayId: newIds.get(stayIdOf(day)) } : day.end,
  }));
  return {
    ...without(tripBody(trip), ['startDate', ...CARD_FIELDS, ...Object.keys(EMPTY_HELPERS)]),
    id,
    name,
    days,
    stays,
    ideas: renamed(trip.ideas, newId),
    calendarSequence: 0,
    ...copiedHelpers(trip, newId),
  };
}
