// @ts-check

import { cutText } from './format.js';
import { readXml } from './xmlText.js';

/** @typedef {[number, number]} LatLon */
/** @typedef {{ name: string, points: LatLon[], heights: number[], times: number[] }} Track
 *   `heights` in whole metres and `times` in milliseconds: one per point, or none */
/** @typedef {{ name: string, lat: number, lon: number }} Waypoint */
/** @typedef {{ name: string, lat: number, lon: number, ele?: string, time?: string }} Point */
/** @typedef {{ name: string, points: Point[] }} Line */
/** @typedef {{ name: string, tracks: Line[], routes: Line[], waypoints: Point[], skippedPoints: number }} Content */

// What an upload may hold (lib/files.js): no character takes less than a byte.
const MAX_CHARACTERS = 10 * 1024 * 1024;
const MAX_VALUE_LENGTH = 2000;
const COORDINATE_DECIMALS = 5;
const LOWEST_METRES = -500;
const HIGHEST_METRES = 9000;

const LATITUDE = /\slat\s?=\s?["']([^"']{1,40})["']/;
const LONGITUDE = /\slon\s?=\s?["']([^"']{1,40})["']/;

const numberIn = (/** @type {string | undefined} */ text) =>
  text?.trim() === '' ? NaN : Number(text);
const degreesIn = (/** @type {string | undefined} */ text) =>
  Number(numberIn(text).toFixed(COORDINATE_DECIMALS));

/** @param {string} attributes @returns {Point} */
const pointOf = (attributes) => ({
  name: '',
  lat: degreesIn(LATITUDE.exec(attributes)?.[1]),
  lon: degreesIn(LONGITUDE.exec(attributes)?.[1]),
});
const isOnEarth = (/** @type {Point} */ { lat, lon }) =>
  Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

/** Where the points of each element belong. @type {Map<string, (content: Content) => Point[] | undefined>} */
const POINT_LISTS = new Map([
  ['trkpt', ({ tracks }) => tracks.at(-1)?.points],
  ['rtept', ({ routes }) => routes.at(-1)?.points],
  ['wpt', ({ waypoints }) => waypoints],
]);
const FIELDS = new Set(['name', 'ele', 'time']);

/** What an element is about, for the texts in it. @param {string} name @param {string} attributes @param {Content} content */
function subjectOf(name, attributes, content) {
  if (name === 'metadata') return content;
  if (POINT_LISTS.has(name)) return pointOf(attributes);
  if (name !== 'trk' && name !== 'rte') return {};
  const line = { name: '', points: [] };
  content[name === 'trk' ? 'tracks' : 'routes'].push(line);
  return line;
}

/** @param {string} text @returns {Content | undefined} */
function contentOf(text) {
  /** @type {Content} */
  const content = { name: '', tracks: [], routes: [], waypoints: [], skippedPoints: 0 };
  /** @type {any[]} */
  const around = [];
  let root = '';
  /** @type {string} what is written since the last tag that opened */
  let value;
  const isRead = readXml(text, {
    open(name, attributes) {
      root ||= name;
      value = '';
      around.push(subjectOf(name, attributes, content));
    },
    text(more) {
      value = cutText(value + more, MAX_VALUE_LENGTH);
    },
    close(name) {
      const subject = around.pop();
      const parent = around.at(-1) ?? {};
      if (FIELDS.has(name)) parent[name] = value.trim();
      const listIn = POINT_LISTS.get(name);
      if (!listIn) return;
      const list = isOnEarth(subject) ? listIn(content) : undefined;
      if (list) list.push(subject);
      else content.skippedPoints += 1;
    },
  });
  return isRead && root === 'gpx' ? content : undefined;
}

const isHeight = (/** @type {number} */ metres) =>
  metres >= LOWEST_METRES && metres <= HIGHEST_METRES;

/** A gap is filled with the height before it, or the first there is. @param {Point[]} points @returns {number[]} */
function heightsOf(points) {
  const written = points.map(({ ele }) => Math.round(numberIn(ele)));
  let height = written.find(isHeight);
  if (height === undefined) return [];
  /** @type {number[]} */
  const heights = [];
  for (const metres of written) {
    if (isHeight(metres)) height = metres;
    heights.push(height);
  }
  return heights;
}

/** @param {Line} line @returns {Track} */
function trackOf({ name, points }) {
  const times = points.map(({ time }) => Date.parse(String(time)));
  return {
    name,
    points: points.map(({ lat, lon }) => [lat, lon]),
    heights: heightsOf(points),
    times: times.every(Number.isFinite) ? times : [],
  };
}

/**
 * The lines in a GPX file, as the upload reads them: its tracks, or its routes where it has none. A
 * track in several pieces is one line.
 *
 * @param {string} text
 * @returns {{
 *   name: string, tracks: Track[], waypoints: Waypoint[], skippedPoints: number, routesLeftOut: number,
 * } | { refused: 'tooLarge' | 'notGpx' | 'noLine' }} `skippedPoints` lie nowhere on earth
 */
export function readGpx(text) {
  if (text.length > MAX_CHARACTERS) return { refused: 'tooLarge' };
  const content = contentOf(text);
  if (!content) return { refused: 'notGpx' };
  const { name, tracks, routes, waypoints, skippedPoints } = content;
  const [linesOfTracks, linesOfRoutes] = [tracks, routes].map((lines) =>
    lines.filter(({ points }) => points.length > 1).map(trackOf),
  );
  const lines = linesOfTracks.length > 0 ? linesOfTracks : linesOfRoutes;
  if (lines.length === 0) return { refused: 'noLine' };
  return {
    name,
    tracks: lines,
    waypoints: waypoints.map(({ name: waypoint, lat, lon }) => ({ name: waypoint, lat, lon })),
    skippedPoints,
    routesLeftOut: lines === linesOfTracks ? linesOfRoutes.length : 0,
  };
}
