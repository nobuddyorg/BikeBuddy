// @ts-check

// The API refuses more (functions/src/lib/validation.js).
export const MAX_STOPS = 10;

/** @typedef {{ lat: number, lon: number, name?: string }} Stop */

/** @param {Stop[]} stops @param {number} index */
export const removeStop = (stops, index) => stops.filter((_, position) => position !== index);

/** @param {Stop[]} stops @param {{ index: number, stop: Stop }} change */
export const replaceStop = (stops, { index, stop }) => stops.with(index, stop);

/**
 * Takes an entry out and puts it in again at another place, the others closing up.
 *
 * @template Entry
 * @param {Entry[]} stops
 * @param {{ from: number, to: number }} move
 */
export const moveStop = (stops, { from, to }) =>
  from === to ? stops : stops.toSpliced(from, 1).toSpliced(to, 0, stops[from]);

/** @param {Stop[]} stops @param {{ index: number, stop: Stop }} addition */
export const insertStop = (stops, { index, stop }) =>
  stops.length < MAX_STOPS ? stops.toSpliced(index, 0, stop) : stops;

/** The other way round; a round trip keeps its start. @param {{ stops: Stop[], roundTrip: boolean }} plan */
export const reverseStops = ({ stops, roundTrip }) =>
  roundTrip ? [...stops.slice(0, 1), ...stops.slice(1).toReversed()] : stops.toReversed();

/** A round trip to a single place is the same either way. @param {{ count: number, roundTrip: boolean }} plan */
export const canReverse = ({ count, roundTrip }) => count >= (roundTrip ? 3 : 2);

/** @param {Stop[]} stops */
export const unnamedStops = (stops) => stops.filter(({ name }) => !name);

/** @param {Stop} stop */
export const positionKey = ({ lat, lon }) => `${lat}/${lon}`;

/**
 * A stop moved or removed since its position was looked up takes no name.
 *
 * @param {Stop[]} stops
 * @param {Stop} named
 */
export const nameStop = (stops, named) =>
  stops.map((stop) => (!stop.name && positionKey(stop) === positionKey(named) ? named : stop));

// The API weighs curves only between two stops, and never on the way home of a round trip.
export const canPreferCurves = (/** @type {number} */ stopCount) => stopCount <= 2;

/**
 * @param {{ index: number, count: number, roundTrip: boolean }} position
 * @returns {{ key: string, params: object }}
 */
export function stopLabel({ index, count, roundTrip }) {
  if (index === 0) return { key: 'planner.start', params: {} };
  if (index === count - 1 && !roundTrip) return { key: 'planner.destination', params: {} };
  return { key: 'planner.via', params: { number: index + 1 } };
}

/** @param {Stop} stop @param {string} locale */
export function formatCoordinates({ lat, lon }, locale) {
  const format = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });
  return `${format.format(lat)} / ${format.format(lon)}`;
}

/** @param {Stop} stop @param {string} locale */
export const stopPlace = (stop, locale) => stop.name ?? formatCoordinates(stop, locale);

const XML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
// XML has no way to write these, and a pasted name can hold them.
const NOT_IN_XML = /[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gu;
const escapeXml = (/** @type {string} */ text) =>
  text.replace(NOT_IN_XML, '').replace(/[&<>]/g, (character) => XML_ENTITIES[character]);

export const nameElement = (/** @type {string | undefined} */ name) =>
  name ? `<name>${escapeXml(name)}</name>` : '';

/** @param {Stop} place */
export const waypoint = ({ name, lat, lon }) =>
  `<wpt lat="${lat}" lon="${lon}">${nameElement(name)}</wpt>`;

/**
 * A track, not a <rte>: a satnav follows its line, where it would calculate a route of its own. Its
 * named stops are waypoints, but for the start and where the route comes by there again: it can be the
 * rider's home.
 *
 * @param {{ name: string, points: [number, number][], stops: Stop[] }} route
 */
export function routeToGpx({ name, points, stops }) {
  const isAtStart = (/** @type {Stop} */ stop) => positionKey(stop) === positionKey(stops[0]);
  const trackPoints = points.map(([lat, lon]) => `<trkpt lat="${lat}" lon="${lon}"/>`);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="BikeBuddy" xmlns="http://www.topografix.com/GPX/1/1">',
    ...stops.filter((stop) => stop.name && !isAtStart(stop)).map(waypoint),
    `<trk>${nameElement(name)}<trkseg>`,
    ...trackPoints,
    '</trkseg></trk>',
    '</gpx>',
  ].join('\n');
}
