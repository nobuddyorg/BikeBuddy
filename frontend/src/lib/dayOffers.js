// @ts-check

import { joinDays, moveDay } from './tripBlocks.js';
import { activeDays, dayDates, dayKind, runDayIds } from './tripDays.js';
import { MAX_DAY_TOURS } from './tripLimits.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {import('./tripDays.js').Day} Day */
/** @typedef {import('./tripRoutes.js').Route} Route */

/** @param {Trip} trip @param {string} dayId */
const dayOf = (trip, dayId) => trip.days.find(({ id }) => id === dayId);

/** What a day takes along when it moves: all nights in a row at a hotel follow the day it is reached. @param {Trip} trip @param {string} dayId */
function movedAlong(trip, dayId) {
  const run = runDayIds(trip, dayId);
  return run[0] === dayId ? run : [];
}

/**
 * Where among the others a day lands that was dropped behind these, for moveDay.
 *
 * @param {Trip} trip @param {{ dayId: string, dayIdsBefore: string[] }} drop
 */
export function dropPlace(trip, { dayId, dayIdsBefore }) {
  const moved = movedAlong(trip, dayId);
  return dayIdsBefore.filter((id) => !moved.includes(id)).length;
}

/**
 * Moves a day to a place counted as for moveDay. A loop that would leave its hotel answers `leaves`:
 * the rider says what becomes of it (moveDayOut).
 *
 * @param {Trip} trip @param {{ dayId: string, toIndex: number }} move
 * @returns {{ operation: ReturnType<typeof moveDay> } | { leaves: number }}
 */
export function dayMove(trip, { dayId, toIndex }) {
  const operation = moveDay(trip, { dayId, toIndex });
  const { refused } = /** @type {{ refused?: string }} */ (operation);
  const isThere = toIndex >= 0 && toIndex < trip.days.length;
  return refused === 'leavesRun' && isThere && dayKind(trip, dayId) === 'loop'
    ? { leaves: toIndex }
    : { operation };
}

/** One place up (`step` -1) or down (1). @param {Trip} trip @param {{ dayId: string, step: number }} move */
export const dayStep = (trip, { dayId, step }) =>
  dayMove(trip, { dayId, toIndex: trip.days.findIndex(({ id }) => id === dayId) + step });

/** @param {ReturnType<typeof dayMove>} move */
const isPossible = (move) => 'leaves' in move || !('refused' in move.operation);

/** Too many stops are worth a word, so only what never fits is left out. @param {Trip} trip @param {string} dayId */
function canJoin(trip, dayId) {
  const operation = joinDays(trip, { dayId });
  return !('refused' in operation) || operation.refused === 'tooManyStops';
}

/** Only on the road: while a trip is planned, its later days are skipped or deleted. @param {Trip} trip @param {{ dayId: string, today: string }} about */
const canEndHere = (trip, { dayId, today }) =>
  Boolean(trip.startDate && trip.startDate <= today) && activeDays(trip).at(-1)?.id !== dayId;

/** A day that is over or runs can have rides. @param {Trip} trip @param {{ day: Day, route?: Route, today: string }} about */
function rideOffers(trip, { day: { id, tourIds = [] }, route, today }) {
  const hasCome = [...dayDates(trip)].some(([dayId, date]) => dayId === id && date <= today);
  return {
    chooseRide: hasCome && tourIds.length < MAX_DAY_TOURS,
    // Beside a recording it would count the day twice.
    mark: hasCome && route !== undefined && tourIds.length === 0,
  };
}

/** @param {Trip} trip @param {{ day: Day, route?: Route, today: string }} about @returns {Record<string, boolean>} */
function offersOf(trip, { day, route, today }) {
  const dayId = day.id;
  const kind = dayKind(trip, dayId);
  const isRidden = kind !== 'rest';
  const isFree = isRidden && !day.lineId;
  const isOneOfMany = activeDays(trip).length > 1;
  return {
    note: true,
    ...rideOffers(trip, { day, route, today }),
    earlier: isPossible(dayStep(trip, { dayId, step: -1 })),
    later: isPossible(dayStep(trip, { dayId, step: 1 })),
    reverse: day.stops.length > 1,
    loop: day.end.kind === 'stay',
    split: isFree && (day.stops.length > 0 || route !== undefined),
    join: canJoin(trip, dayId),
    duplicate: isRidden,
    planB: isFree && !day.planB,
    movable: day.lineId !== undefined && route !== undefined,
    transfer: isFree,
    optional: isRidden,
    skip: isRidden && isOneOfMany,
    endHere: canEndHere(trip, { dayId, today }),
    nearby: isFree && route !== undefined,
    suggestLoop: kind === 'rest' && day.end.kind === 'stay',
    gpx: route !== undefined,
    toPlans: isFree && kind !== 'open',
    delete: isOneOfMany,
  };
}

/**
 * What the menu of a day offers, by name; a skipped day comes back or goes for good.
 *
 * @param {Trip} trip @param {{ dayId: string, route?: Route, today: string }} about `today` where the rider is
 * @returns {Set<string>}
 */
export function dayOffers(trip, { dayId, route, today }) {
  const day = dayOf(trip, dayId);
  if (!day) return new Set();
  if (day.skipped) return new Set(['restore', 'delete']);
  const offers = Object.entries(offersOf(trip, { day, route, today }));
  return new Set(offers.flatMap(([name, isOffered]) => (isOffered ? [name] : [])));
}
