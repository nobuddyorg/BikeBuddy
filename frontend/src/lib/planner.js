// @ts-check

// The API refuses more (functions/src/lib/validation.js).
export const MAX_STOPS = 10;

/** @typedef {{ lat: number, lon: number }} Stop */

/** @param {Stop[]} stops @param {Stop} stop */
export const addStop = (stops, stop) => (stops.length < MAX_STOPS ? [...stops, stop] : stops);

/** @param {Stop[]} stops @param {number} index */
export const removeStop = (stops, index) => stops.filter((_, position) => position !== index);

/** @param {Stop[]} stops @param {{ index: number, stop: Stop }} change */
export const replaceStop = (stops, { index, stop }) => stops.with(index, stop);

/** Swaps a stop with the one before it. @param {Stop[]} stops @param {number} index */
export const moveStopUp = (stops, index) =>
  index === 0 ? stops : stops.with(index, stops[index - 1]).with(index - 1, stops[index]);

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

const XML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
const escapeXml = (/** @type {string} */ text) =>
  text.replace(/[&<>]/g, (character) => XML_ENTITIES[character]);

/**
 * A track, not a <rte>: a satnav follows its line, where it would calculate a route of its own.
 *
 * @param {{ name: string, points: [number, number][] }} route
 */
export function routeToGpx({ name, points }) {
  const trackPoints = points.map(([lat, lon]) => `<trkpt lat="${lat}" lon="${lon}"/>`);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="BikeBuddy" xmlns="http://www.topografix.com/GPX/1/1">',
    `<trk><name>${escapeXml(name)}</name><trkseg>`,
    ...trackPoints,
    '</trkseg></trk>',
    '</gpx>',
  ].join('\n');
}
