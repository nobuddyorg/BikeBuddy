// @ts-check

// The part of the map a rain picture shows, in the metres of EPSG:3857 as the service wants it.

/** @typedef {import('./earthDistance.js').Position} Position */
/** @typedef {{ south: number, west: number, north: number, east: number }} Bounds in degrees */
/**
 * @typedef {Bounds & {
 *   metres: { minX: number, minY: number, maxX: number, maxY: number }, width: number, height: number,
 * }} Section `width` and `height` are those of its pictures, in pixels
 */

const EARTH_RADIUS_METRES = 6_378_137;
/** From the middle of the world map to each of its edges. */
const WORLD_METRES = Math.PI * EARTH_RADIUS_METRES;
/** Where the map ends in the north and south. */
const LAST_LATITUDE = 85.05;
/** The service has 6 km between two values: more pixels would show nothing more. */
const LONGEST_SIDE_PX = 512;
/** Around what is visible, as a share of it: a small move of the map then asks for nothing. */
const MARGIN = 0.2;
/** Closer than this, the pixels of a picture would show as squares. */
const MOST_TIMES_WIDER = 4;

/** @param {number} value @param {number} most */
const within = (value, most) => Math.min(most, Math.max(-most, value));
const toRadians = (/** @type {number} */ degrees) => (degrees * Math.PI) / 180;
const toDegrees = (/** @type {number} */ radians) => (radians * 180) / Math.PI;

const xOf = (/** @type {number} */ lon) => EARTH_RADIUS_METRES * toRadians(lon);
const yOf = (/** @type {number} */ lat) =>
  EARTH_RADIUS_METRES * Math.log(Math.tan(Math.PI / 4 + toRadians(within(lat, LAST_LATITUDE)) / 2));
const lonOf = (/** @type {number} */ x) => toDegrees(x / EARTH_RADIUS_METRES);
const latOf = (/** @type {number} */ y) =>
  toDegrees(2 * Math.atan(Math.exp(y / EARTH_RADIUS_METRES)) - Math.PI / 2);

/** A map dragged around the world shows a copy of it, where nobody knows of rain. @param {Bounds} view @returns {Bounds} */
function onFirstMap({ south, west, north, east }) {
  const turned = 360 * Math.round((west + east) / 2 / 360);
  return { south, west: west - turned, north, east: east - turned };
}

/** What to ask pictures of, for what the map shows. @param {Bounds} view @returns {Section} */
export function sectionFor(view) {
  const { south, west, north, east } = onFirstMap(view);
  const [left, bottom, right, top] = [xOf(west), yOf(south), xOf(east), yOf(north)];
  const [marginX, marginY] = [MARGIN * (right - left), MARGIN * (top - bottom)];
  const [minX, minY, maxX, maxY] = [
    left - marginX,
    bottom - marginY,
    right + marginX,
    top + marginY,
  ].map((metres) => Math.round(within(metres, WORLD_METRES)));
  const pxPerMetre = LONGEST_SIDE_PX / Math.max(maxX - minX, maxY - minY);
  return {
    south: latOf(minY),
    west: lonOf(minX),
    north: latOf(maxY),
    east: lonOf(maxX),
    metres: { minX, minY, maxX, maxY },
    width: Math.round((maxX - minX) * pxPerMetre),
    height: Math.round((maxY - minY) * pxPerMetre),
  };
}

/** @param {Bounds} inner @param {Bounds} outer */
export const isInside = (inner, outer) =>
  inner.south >= outer.south &&
  inner.north <= outer.north &&
  inner.west >= outer.west &&
  inner.east <= outer.east;

/** Whether its pictures still do for what the map shows now. @param {Section} section @param {Bounds} view */
export function stillShows(section, view) {
  const shown = onFirstMap(view);
  const timesWider = (section.east - section.west) / (shown.east - shown.west);
  return isInside(shown, section) && timesWider <= MOST_TIMES_WIDER;
}

/** Which pixel of a picture a place lies in, row by row from the north-west. @param {Section} section @param {Position} place @returns {number} -1 outside */
export function pixelAt({ metres: { minX, minY, maxX, maxY }, width, height }, { lat, lon }) {
  const column = Math.floor(((xOf(lon) - minX) / (maxX - minX)) * width);
  const row = Math.floor(((maxY - yOf(lat)) / (maxY - minY)) * height);
  const isThere = column >= 0 && column < width && row >= 0 && row < height;
  return isThere ? row * width + column : -1;
}
