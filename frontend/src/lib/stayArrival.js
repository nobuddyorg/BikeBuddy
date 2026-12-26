// @ts-check

import { checkInFit } from './bookingFit.js';
import { daySchedule } from './daySchedule.js';
import { inheritedSettings, nightsAt } from './tripDays.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {import('./tripDays.js').Stay} Stay */

/**
 * When the rider reaches a hotel and whether it checks in then.
 *
 * @param {Trip} trip
 * @param {{ stay: Stay, routes: Map<string, import('./tripRoutes.js').DayRoute> }} arrival
 * @returns {{ minute: number, fit: ReturnType<typeof checkInFit> } | undefined} nothing while nobody
 *   sleeps there or the route is not known
 */
export function stayArrival(trip, { stay, routes }) {
  const dayId = nightsAt(trip).find(({ stayId }) => stayId === stay.id)?.dayIds[0];
  const day = trip.days.find(({ id }) => id === dayId);
  const checkpoints = day && routes.get(day.id)?.route?.checkpoints;
  if (!checkpoints) return undefined;
  const { departMinute, breakMinutes } = { ...inheritedSettings(trip, day.id), ...day };
  const { arrivals } = daySchedule({
    checkpoints,
    visits: day.stops.map(({ visitMinutes = 0 }) => visitMinutes),
    departMinute,
    breakMinutes,
  });
  const minute = arrivals[arrivals.length - 1];
  const { checkInFromMinute: fromMinute, checkInUntilMinute: untilMinute } = stay;
  return { minute, fit: checkInFit({ arriveMinute: minute, fromMinute, untilMinute }) };
}
