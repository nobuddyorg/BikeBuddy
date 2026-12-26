// @ts-check

import { daySchedule } from './daySchedule.js';
import { inheritedSettings } from './tripDays.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {import('./tripRoutes.js').DayRoute} DayRoute */

/**
 * When each day leaves and arrives at its stops and its end.
 *
 * @param {Trip} trip @param {Map<string, DayRoute>} routes
 * @returns {Map<string, number[]>} minutes after midnight, the first is the departure; no entry for a day
 *   whose route is not calculated yet
 */
export const tripTimes = (trip, routes) =>
  new Map(
    trip.days.flatMap((day) => {
      const route = routes.get(day.id)?.route;
      if (!route) return [];
      const { departMinute, breakMinutes } = { ...inheritedSettings(trip, day.id), ...day };
      const visits = day.stops.map(({ visitMinutes = 0 }) => visitMinutes);
      const { checkpoints } = route;
      return [[day.id, daySchedule({ checkpoints, visits, departMinute, breakMinutes }).arrivals]];
    }),
  );
