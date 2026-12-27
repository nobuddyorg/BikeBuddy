// @ts-check

import { setDaySettings } from './tripBlocks.js';
import { dayDates } from './tripDays.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {import('./tripDays.js').Position} Position */
/**
 * As the API answers it (functions/src/lib/closureAnswer.js); `at` is a place to go round, and without
 * `detourKm` there is no way round. Nothing here ever says that a road is open.
 *
 * @typedef {{ closed: false, unchecked?: true } | {
 *   closed: true, at: Position, detourKm?: number, detourSeconds?: number,
 * }} Closure
 */

/** The trip and its routes by day. @typedef {{ trip: Trip, routes: Map<string, import('./tripRoutes.js').DayRoute> }} Planned */

/** @param {Trip} trip @param {string} dayId @returns {any} */
const dayOf = (trip, dayId) => trip.days.find(({ id }) => id === dayId);

/**
 * What the answer about a day depends on, all of it: its route, its date and its hour. '' where there is
 * nothing to ask: no date yet, or over; no route yet, or only roads that are always open.
 *
 * @param {Planned} planned @param {{ dayId: string, today: string }} asked `today` is 'YYYY-MM-DD'
 */
export function closureKey({ trip, routes }, { dayId, today }) {
  const route = routes.get(dayId)?.route;
  const date = dayDates(trip).get(dayId) ?? '';
  if (!route?.hasTimeRestrictions || date < today) return '';
  const { departMinute = trip.defaults.departMinute } = dayOf(trip, dayId);
  return `${route.routeId} ${date} ${departMinute}`;
}

/** The day avoids the closed place from now on. @param {Trip} trip @param {{ dayId: string, at: Position }} closed */
export function goingRound(trip, { dayId, at }) {
  const { avoid = [] } = dayOf(trip, dayId);
  return setDaySettings(trip, { dayId, settings: { avoid: [...avoid, at] } });
}

/**
 * What a closed road is worth a look for: the way round it or, without one, the day.
 *
 * @param {Trip} trip @param {{ dayId: string, closure: Closure }} found
 * @returns {import('./tripHints.js').Hint[]}
 */
export function closureHint(trip, { dayId, closure }) {
  if (!closure.closed) return [];
  const { at, detourKm: distanceKm } = closure;
  return distanceKm === undefined
    ? [{ kind: 'noWayRound', dayId, dialog: 'showDay' }]
    : [
        {
          kind: 'closedRoad',
          dayId,
          values: { distanceKm },
          operation: goingRound(trip, { dayId, at }),
        },
      ];
}
