// @ts-check

import { scaledLines } from './shareLayout.js';
import { readDays, dayColours, dayDates, dayNumbers, stayIdOf } from './tripDays.js';
import { daySchedules } from './dayTimes.js';
import { dayFigures } from './tripFigures.js';
import { dayNames, endPlace, startPlaces } from './tripNames.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {import('./routeSection.js').Point} Position on the drawing */
/** @typedef {import('./tripDays.js').Position & { name: string, minute?: number, km?: number }} Point on the way, with when and after how many kilometres once there is a route; '' for one without a name */
/**
 * @typedef {{
 *   number: number, date: string, title: string, name: string, kind: string, note: string, colour: string,
 *   figures?: import('./tripFigures.js').Figures, way: Point[], outline: [number, number][],
 *   hotel?: import('./tripDays.js').Stay, isReached: boolean,
 * }} Page `date` is '' without one; `title` is what the rider called it; `way` from the start over the stops to the end, empty for a day
 *   without a route; `outline` empty until the route is known; `hotel` for the night, `isReached` on the
 *   first day there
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
  const [starts, colours] = [startPlaces(trip), dayColours(trip)];
  return readDays(trip).map(({ day, kind }, index, days) => {
    const { id, title, note, stops, end } = day;
    const { arrivals = [] } = schedules.get(id) ?? {};
    const route = routes.get(id)?.route;
    const places = figures.has(id) ? [starts.get(id), ...stops, endPlace(trip, end)] : [];
    // A loop over nothing else would not say which way to ride.
    const isListed = kind === 'loop' && stops.every(({ through }) => through);
    return {
      number: Number(numbers.get(id)),
      date: dates.get(id) ?? '',
      title,
      name: String(names.get(id)),
      kind,
      note,
      colour: colours.get(id)?.colour ?? '',
      figures: figures.get(id),
      way: places.flatMap((/** @type {any} */ { name, lat, lon, through }, place) =>
        through && !isListed
          ? []
          : [{ name, lat, lon, minute: arrivals[place], km: route?.checkpoints[place]?.km }],
      ),
      outline: route?.outline ?? [],
      hotel: trip.stays.find(({ id: stayId }) => stayId === end.stayId),
      isReached: stayIdOf(day) !== (index > 0 && stayIdOf(days[index - 1].day)),
    };
  });
}

/**
 * The way of a day as a line with a dot for each of its places, in the units of a drawing of this size.
 *
 * @param {Pick<Page, 'outline' | 'way'>} page @param {{ width: number, height: number }} size
 * @returns {{ line: Position[], dots: Position[] }}
 */
export function daySketch({ outline, way }, size) {
  const places = way.map(({ lat, lon }) => /** @type {[number, number]} */ ([lat, lon]));
  const [line, dots] = scaledLines({
    lines: [{ parts: [outline] }, { parts: [places] }],
    map: { x: 0, y: 0, ...size },
  });
  return { line: line.parts[0], dots: dots.parts[0] };
}
