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
// About two kilometres: a place farther away tells nothing about the shift at the home.
const GRID_DEGREES = 0.02;
// About fifty metres.
const DOOR_CELL_DEGREES = 0.0005;
const LITTLE_SHOWN = 0.2;

const kmPerDegreeEast = (/** @type {number} */ lat) =>
  KM_PER_DEGREE * Math.cos((lat * Math.PI) / 180);

/** The shorter way round: across the date line it is no way round the earth. */
const shortWay = (/** @type {number} */ degrees) => ((degrees + 540) % 360) - 180;

/** Kilometres east and north of a place; over a few of them a flat earth will do. @param {Place} origin */
const flatAround =
  (origin) =>
  (/** @type {LatLon} */ [lat, lon]) => ({
    x: shortWay(lon - origin.lon) * kmPerDegreeEast(origin.lat),
    y: (lat - origin.lat) * KM_PER_DEGREE,
  });

/** @param {LatLon} from @param {LatLon} to */
function distanceKm([lat, lon], to) {
  const { x, y } = flatAround({ lat, lon })(to);
  return Math.hypot(x, y);
}

/** Many rides from one door need one circle. @param {Place[]} homes */
const differentHomes = (homes) => [
  ...new Map(
    homes.map((home) => [
      [home.lat, home.lon].map((value) => Math.round(value / DOOR_CELL_DEGREES)).join(),
      home,
    ]),
  ).values(),
];

/** SplitMix64: whole numbers, as a browser may calculate a sine anew. @param {bigint} state */
function stirred(state) {
  const once = BigInt.asUintN(64, (state ^ (state >> 30n)) * 0xbf58476d1ce4e5b9n);
  const twice = BigInt.asUintN(64, (once ^ (once >> 27n)) * 0x94d049bb133111ebn);
  return twice ^ (twice >> 31n);
}

/** The same number from 0 to 1 for the same values, and an unrelated one for others. @param {number[]} values */
const scatter = (values) =>
  Number(
    values.reduce((state, value) => stirred(state ^ BigInt(Math.round(value * 2 ** 52))), 0n) >>
      11n,
  ) /
  2 ** 53;

/** Two unrelated numbers, spread around zero like a bell. @param {number[]} seeds */
function bellPair(seeds) {
  const angle = 2 * Math.PI * scatter([...seeds, 1]);
  const size = Math.sqrt(-2 * Math.log(1 - scatter([...seeds, 2])));
  return { x: size * Math.cos(angle), y: size * Math.sin(angle) };
}

/**
 * The same, but changing evenly from place to place: rides that start a few metres apart have nearly
 * the same pair wherever the home lies.
 *
 * @param {Place} place @param {number[]} seeds
 */
function bellPairAt({ lat, lon }, seeds) {
  const [south, west] = [lat, lon].map((value) => Math.floor(value / GRID_DEGREES));
  const corners = [0, 1].flatMap((up) =>
    [0, 1].map((right) => ({
      weight:
        (1 - Math.abs(lat / GRID_DEGREES - south - up)) *
        (1 - Math.abs(lon / GRID_DEGREES - west - right)),
      ...bellPair([...seeds, south + up, west + right]),
    })),
  );
  const width = Math.hypot(...corners.map(({ weight }) => weight));
  return {
    x: corners.reduce((sum, { weight, x }) => sum + weight * x, 0) / width,
    y: corners.reduce((sum, { weight, y }) => sum + weight * y, 0) / width,
  };
}

/**
 * The circle to hide around a home. Its centre depends on the size too: two sizes moved the same way
 * would point at the home between them.
 *
 * @param {{ home: Place, radiusKm: number, shift: number }} wish @returns {Circle}
 */
function circleAround({ home, radiusKm, shift }) {
  const { x, y } = bellPairAt(home, [shift, radiusKm]);
  const angle = Math.atan2(y, x);
  // Turns the bell into centres spread evenly over the area.
  const km = MOST_SHIFT * radiusKm * Math.sqrt(1 - Math.exp(-(x ** 2 + y ** 2) / 2));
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
      // The same place, counted over the date line either way.
      [lon - 360, lon, lon + 360].some((x) =>
        isNearBox({ box, point: { x, y: lat }, reach: radiusKm / kmPerDegreeEast(lat) }),
      ),
    )
    .reduce((pieces, circle) => pieces.flatMap((piece) => cutOut(piece, circle)), [part]);
}

/** Where the lines start and end. @param {Pick<Line, 'parts'>[]} lines @returns {Place[]} */
export const homesOf = (lines) =>
  lines
    .map(({ parts }) => parts.flat())
    .filter((points) => points.length > 0)
    .flatMap((points) => [points[0], points[points.length - 1]])
    .map(([lat, lon]) => ({ lat, lon }));

/** @param {LatLon[][]} parts */
export const lengthKm = (parts) =>
  parts
    .flatMap((part) => part.slice(1).map((point, index) => distanceKm(part[index], point)))
    .reduce((sum, km) => sum + km, 0);

/**
 * The lines without what lies in a circle around each home, for a picture that others see.
 *
 * @template {Line} L
 * @param {{ lines: L[], homes: Place[], radiusKm: number, shift: number }} wish `homes` of all the
 *   rider's lines, not only these: one that starts elsewhere may pass the home. `shift` is a random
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
