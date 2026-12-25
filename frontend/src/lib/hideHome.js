// @ts-check

import { boxAround, isNearBox } from './linePicking.js';
import { distanceToSegment } from './routeSection.js';

/** @typedef {[number, number]} LatLon */
/** @typedef {{ lat: number, lon: number }} Place */
/** @typedef {{ id: string, parts: LatLon[][] }} Line */
/** @typedef {{ lat: number, lon: number, radiusKm: number }} Circle */

const KM_PER_DEGREE = 111.195;
// The home stays well inside the circle, and is not its centre.
const MOST_SHIFT = 0.4;
// Rides start a few metres apart; within one cell of this size they start at the same home.
const HOME_CELL_DEGREES = 0.02;
// About fifty metres.
const DOOR_CELL_DEGREES = 0.0005;
const LITTLE_SHOWN = 0.2;

const kmPerDegreeEast = (/** @type {number} */ lat) =>
  KM_PER_DEGREE * Math.cos((lat * Math.PI) / 180);

/** Kilometres east and north of a place; over a few of them a flat earth will do. @param {Place} origin */
const flatAround =
  (origin) =>
  (/** @type {LatLon} */ [lat, lon]) => ({
    x: (lon - origin.lon) * kmPerDegreeEast(origin.lat),
    y: (lat - origin.lat) * KM_PER_DEGREE,
  });

/** @param {LatLon} from @param {LatLon} to */
function distanceKm([lat, lon], to) {
  const { x, y } = flatAround({ lat, lon })(to);
  return Math.hypot(x, y);
}

/** @param {Place} place @param {number} degrees how large the cells are */
const cellOf = ({ lat, lon }, degrees) => [lat, lon].map((value) => Math.round(value / degrees));

/** Many rides from one door need one circle. @param {Place[]} homes */
const differentHomes = (homes) => [
  ...new Map(homes.map((home) => [cellOf(home, DOOR_CELL_DEGREES).join(), home])).values(),
];

/** The same number from 0 to 1 for the same values, and an unrelated one for others. @param {number[]} values */
function scatter(values) {
  const mixed = values.reduce((sum, value) => Math.sin(sum + value) * 43_758.5453, 0);
  return mixed - Math.floor(mixed);
}

/**
 * The circle to hide around a home. Its centre depends on the size too: two sizes moved the same way
 * would point at the home between them.
 *
 * @param {{ home: Place, radiusKm: number, shift: number }} wish @returns {Circle}
 */
function circleAround({ home, radiusKm, shift }) {
  const cell = cellOf(home, HOME_CELL_DEGREES);
  const angle = 2 * Math.PI * scatter([shift, ...cell, radiusKm]);
  // The root spreads the centres evenly over the area instead of crowding them at the home.
  const km = MOST_SHIFT * radiusKm * Math.sqrt(scatter([radiusKm, ...cell, shift]));
  return {
    lat: home.lat + (km * Math.sin(angle)) / KM_PER_DEGREE,
    lon: home.lon + (km * Math.cos(angle)) / kmPerDegreeEast(home.lat),
    radiusKm,
  };
}

/** What is left of a part outside the circle, also where a line crosses it without a point in it. */
function cutOut(/** @type {LatLon[]} */ part, /** @type {Circle} */ circle) {
  const flat = part.map(flatAround(circle));
  const centre = { x: 0, y: 0 };
  /** @type {LatLon[][]} */
  const pieces = [];
  part.forEach((point, index) => {
    const goesOn =
      index > 0 && distanceToSegment(centre, flat[index - 1], flat[index]) > circle.radiusKm;
    if (goesOn) pieces[pieces.length - 1].push(point);
    else pieces.push([point]);
  });
  // A point inside is reached by no line and left by none, so it stands alone.
  return pieces.filter((piece) => piece.length > 1);
}

/** Only circles near the part are cut out: a collection has hundreds, and most lie elsewhere. */
function visiblePieces(/** @type {LatLon[]} */ part, /** @type {Circle[]} */ circles) {
  const box = boxAround(part.map(([lat, lon]) => ({ x: lon, y: lat })));
  return circles
    .filter(({ lat, lon, radiusKm }) =>
      isNearBox({ box, point: { x: lon, y: lat }, reach: radiusKm / kmPerDegreeEast(lat) }),
    )
    .reduce((pieces, circle) => pieces.flatMap((piece) => cutOut(piece, circle)), [part]);
}

/** Where the lines start and end. @param {Line[]} lines @returns {Place[]} */
export const homesOf = (lines) =>
  lines
    .map(({ parts }) => parts.flat())
    .filter((points) => points.length > 0)
    .flatMap((points) => [points[0], points[points.length - 1]])
    .map(([lat, lon]) => ({ lat, lon }));

/** @param {LatLon[][]} parts */
const lengthKm = (parts) =>
  parts
    .flatMap((part) => part.slice(1).map((point, index) => distanceKm(part[index], point)))
    .reduce((sum, km) => sum + km, 0);

/**
 * The lines without what lies in a circle around each home, for a picture that others see.
 *
 * @template {Line} L
 * @param {{ lines: L[], homes: Place[], radiusKm: number, shift: number }} wish `shift` is a random
 *   number from 0 to 1 the device keeps: always the same one, or many pictures reveal the home
 * @returns {{ lines: L[], mostlyHiddenIds: string[] }} the ids of which less than a fifth is left
 */
export function hideHome({ lines, homes, radiusKm, shift }) {
  const circles = differentHomes(homes).map((home) => circleAround({ home, radiusKm, shift }));
  const shown = lines.map((line) => ({
    ...line,
    parts: line.parts.flatMap((part) => visiblePieces(part, circles)),
  }));
  return {
    lines: shown,
    mostlyHiddenIds: lines
      .filter(({ parts }, index) => lengthKm(shown[index].parts) < LITTLE_SHOWN * lengthKm(parts))
      .map(({ id }) => id),
  };
}
