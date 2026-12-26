// @ts-check

import { readDays, dayDates, dayNumbers, stayIdOf } from './tripDays.js';
import { daySchedules } from './dayTimes.js';
import { dayFigures } from './tripFigures.js';
import { dayNames, endPlace, startPlaces } from './tripNames.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {{ name: string, minute?: number }} Point on the way, with its time once there is a route; '' for one without a name */
/**
 * @typedef {{
 *   number: number, date: string, name: string, kind: string, note: string,
 *   figures?: import('./tripFigures.js').Figures, way: Point[], hotel?: import('./tripDays.js').Stay,
 * }} Page `date` is '' without one; `way` from the start over the stops to the end, empty for a day
 *   without a route; `hotel` on the day it is reached
 */

/**
 * What a rider wants to have on paper of each day that counts.
 *
 * @param {Trip} trip @param {Map<string, import('./tripRoutes.js').DayRoute>} routes
 * @returns {Page[]}
 */
export function roadBook(trip, routes) {
  const [names, numbers, dates] = [dayNames(trip), dayNumbers(trip), dayDates(trip)];
  const [figures, schedules] = [dayFigures(trip, routes), daySchedules(trip, routes)];
  const starts = startPlaces(trip);
  return readDays(trip).map(({ day, kind }, index, days) => {
    const { id, note, stops, end } = day;
    const minutes = schedules.get(id)?.arrivals ?? [];
    const isReached = stayIdOf(day) !== (index > 0 && stayIdOf(days[index - 1].day));
    const places = figures.has(id) ? [starts.get(id), ...stops, endPlace(trip, end)] : [];
    return {
      number: Number(numbers.get(id)),
      date: dates.get(id) ?? '',
      name: String(names.get(id)),
      kind,
      note,
      figures: figures.get(id),
      way: places.flatMap((/** @type {any} */ { name, through }, place) =>
        through ? [] : [{ name, minute: minutes[place] }],
      ),
      hotel: isReached ? trip.stays.find(({ id: stayId }) => stayId === end.stayId) : undefined,
    };
  });
}
