// @ts-check

import { heightsAlong } from './lineHeights.js';
import { escapeXml } from './planner.js';
import { dayDates, dayNumbers } from './tripDays.js';
import { dayNames, endPlace } from './tripNames.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {import('./tripDays.js').Day} Day */
/** @typedef {import('./tripDays.js').Place} Place */

const nameElement = (/** @type {string} */ name) => (name ? `<name>${escapeXml(name)}</name>` : '');

/** @param {Place} place */
const waypoint = ({ name, lat, lon }) =>
  `<wpt lat="${lat}" lon="${lon}">${nameElement(name)}</wpt>`;

/** Each place once, although one sleeps there several nights. @param {Trip} trip @param {Day[]} days */
function waypoints(trip, days) {
  const places = days.flatMap(({ stops, end }) => [
    ...stops.filter(({ through }) => !through),
    // The start can be the rider's home, and the line shows it anyway.
    ...(end.kind === 'start' ? [] : [endPlace(trip, end)]),
  ]);
  return [...new Set(places.flatMap((place) => (place ? waypoint(place) : [])))];
}

/** @param {{ name: string, route: import('./lineHeights.js').Line }} track */
function trackElement({ name, route }) {
  const heights = heightsAlong(route);
  const points = route.points.map(([lat, lon], index) =>
    heights.length > 0
      ? `<trkpt lat="${lat}" lon="${lon}"><ele>${heights[index]}</ele></trkpt>`
      : `<trkpt lat="${lat}" lon="${lon}"/>`,
  );
  return `<trk>${nameElement(name)}<trkseg>\n${points.join('\n')}\n</trkseg></trk>`;
}

/**
 * Days of a trip as a GPX file: a track per day, its stops and nights as waypoints. One day alone
 * carries its date, which an upload takes for the ride; noon is the same date everywhere in Europe.
 *
 * @param {Trip} trip
 * @param {{
 *   dayIds: string[], routes: Map<string, import('./lineHeights.js').Line>,
 *   dayLabel: (number: number) => string,
 * }} days `dayIds` of the days with a route, `routes` those that are loaded with their points
 * @returns {{ gpx: string, missingDayIds: string[] }} `missingDayIds`: not in the file, as their route
 *   is not loaded; '' as `gpx` where none is
 */
export function tripToGpx(trip, { dayIds, routes, dayLabel }) {
  const missingDayIds = dayIds.filter((id) => !routes.has(id));
  const days = trip.days.filter(({ id }) => dayIds.includes(id) && routes.has(id));
  if (days.length === 0) return { gpx: '', missingDayIds };
  const [names, numbers, dates] = [dayNames(trip), dayNumbers(trip), dayDates(trip)];
  const labelled = days.map(({ id }) => ({
    name: [dayLabel(Number(numbers.get(id))), names.get(id)].filter(Boolean).join(': '),
    route: /** @type {import('./lineHeights.js').Line} */ (routes.get(id)),
  }));
  const [date, ...otherDates] = days.map(({ id }) => dates.get(id));
  const time = date && otherDates.length === 0 ? `<time>${date}T12:00:00Z</time>` : '';
  const title = days.length === 1 ? labelled[0].name : trip.name;
  const gpx = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="BikeBuddy" xmlns="http://www.topografix.com/GPX/1/1">',
    `<metadata>${nameElement(title)}${time}</metadata>`,
    ...waypoints(trip, days),
    ...labelled.map(trackElement),
    '</gpx>',
  ].join('\n');
  return { gpx, missingDayIds };
}
