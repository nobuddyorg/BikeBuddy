// @ts-check

import { bookingFit, checkInFit } from './bookingFit.js';
import { dayLoad, medianSeconds } from './dayLoad.js';
import { daySchedule } from './daySchedule.js';
import { sunTimes } from './sunTimes.js';
import { dayDates, inheritedSettings, nightsAt, readDays } from './tripDays.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {import('./tripDays.js').Stay} Stay */
/** @typedef {import('./tripHints.js').Fit} Fit */
/** @typedef {import('./dayLoad.js').Load} Load */
/** @typedef {Map<string, import('./tripRoutes.js').DayRoute>} Routes */
/** @typedef {Map<string, ReturnType<typeof daySchedule>>} Schedules */

/** @param {number[]} arrivals */
const lastOf = (arrivals) => arrivals[arrivals.length - 1];

/** When the rider is where, of each day whose route is known. @param {Trip} trip @param {Routes} routes @returns {Schedules} */
export const daySchedules = (trip, routes) =>
  new Map(
    trip.days.flatMap((day) => {
      const route = routes.get(day.id)?.route;
      if (!route) return [];
      const { departMinute, breakMinutes } = { ...inheritedSettings(trip, day.id), ...day };
      const visits = day.stops.map(({ visitMinutes = 0 }) => visitMinutes);
      const { checkpoints } = route;
      return [[day.id, daySchedule({ checkpoints, visits, departMinute, breakMinutes })]];
    }),
  );

/** The stay each night in a row begins at, by the day it is reached: later the rider has the key. @param {Trip} trip @returns {Map<string, Stay>} */
const reachedStays = (trip) =>
  new Map(
    nightsAt(trip).map(({ stayId, dayIds }) => [
      dayIds[0],
      /** @type {Stay} */ (trip.stays.find(({ id }) => id === stayId)),
    ]),
  );

/**
 * When the rider reaches a hotel, and whether it checks in then: by day, for those with a hotel that
 * is reached and a route that is known.
 *
 * @param {Trip} trip @param {Schedules} schedules
 * @returns {Map<string, { arriveMinute: number, fit: ReturnType<typeof checkInFit> }>}
 */
export const hotelArrivals = (trip, schedules) =>
  new Map(
    [...reachedStays(trip)].flatMap(([dayId, stay]) => {
      const schedule = schedules.get(dayId);
      if (!schedule) return [];
      const arriveMinute = lastOf(schedule.arrivals);
      const fit = checkInFit({
        arriveMinute,
        fromMinute: stay.checkInFromMinute,
        untilMinute: stay.checkInUntilMinute,
      });
      return [[dayId, { arriveMinute, fit }]];
    }),
  );

/**
 * The same for one hotel, as it would be with what is typed about it.
 *
 * @param {Trip} trip @param {{ stay: Stay, routes: Routes }} typed
 * @returns {{ arriveMinute: number, fit: ReturnType<typeof checkInFit> } | undefined} nothing while
 *   nobody sleeps there or the route is not known
 */
export function stayArrival(trip, { stay, routes }) {
  const nights = nightsAt(trip).find(({ stayId }) => stayId === stay.id);
  const stays = trip.stays.map((other) => (other.id === stay.id ? stay : other));
  return (
    nights && hotelArrivals({ ...trip, stays }, daySchedules(trip, routes)).get(nights.dayIds[0])
  );
}

/**
 * What makes a day too much, for the days whose route is known.
 *
 * @param {Trip} trip
 * @param {{ routes: Routes, schedules: Schedules, utcOffsetOn: (date: string) => number }} known
 *   `utcOffsetOn` answers how many minutes the clock of the place is ahead of UTC on that date
 * @returns {Map<string, Load[]>}
 */
export function tripLoads(trip, { routes, schedules, utcOffsetOn }) {
  const dates = dayDates(trip);
  const stays = reachedStays(trip);
  const ridden = readDays(trip).flatMap(({ day, to }) => {
    const route = routes.get(day.id)?.route;
    return route ? [{ dayId: day.id, route, to }] : [];
  });
  const median = medianSeconds(ridden.map(({ route }) => route));
  const sunset = (/** @type {string | undefined} */ date, /** @type {any} */ { lat, lon }) =>
    date === undefined
      ? undefined
      : sunTimes({ lat, lon, date, utcOffsetMinutes: utcOffsetOn(date) }).setMinute;
  return new Map(
    ridden.map(({ dayId, route, to }) => [
      dayId,
      dayLoad({
        route,
        schedule: /** @type {ReturnType<typeof daySchedule>} */ (schedules.get(dayId)),
        longDayHours: trip.defaults.longDayHours,
        medianSeconds: median,
        sunsetMinute: sunset(dates.get(dayId), to),
        stay: stays.get(dayId),
      }),
    ]),
  );
}

/** Whether each booking is for the nights the trip has at its hotel. @param {Trip} trip @returns {Fit[]} */
export function stayFits(trip) {
  const runs = nightsAt(trip);
  return trip.stays.map((stay) => ({
    stayId: stay.id,
    dayId: runs.find(({ stayId }) => stayId === stay.id)?.dayIds[0] ?? '',
    booking: bookingFit({ stay, runs }),
  }));
}
