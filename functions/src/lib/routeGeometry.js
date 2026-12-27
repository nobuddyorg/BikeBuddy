// @ts-check
'use strict';

const METERS_PER_DEGREE = 111320;
const POLYLINE_PRECISION = 1e6;
// Shorter hops are digitising noise, whose heading means nothing.
const MIN_HOP_METERS = 5;
// A sharper single kink is a junction in town; a real hairpin is drawn with several points.
const MAX_BEND_DEGREES = 60;
// Wide enough for both carriageways of a motorway to count as one road.
const CELL_METERS = 150;
const SAMPLE_METERS = 50;

/** @typedef {[number, number]} Point latitude, longitude */

/** @param {string} encoded @param {number} start */
function readPolylineNumber(encoded, start) {
  let index = start;
  let shift = 0;
  let value = 0;
  let chunk;
  do {
    chunk = encoded.charCodeAt(index) - 63;
    value |= (chunk & 0x1f) << shift;
    shift += 5;
    index += 1;
  } while (chunk >= 0x20);
  return { value: value & 1 ? ~(value >> 1) : value >> 1, next: index };
}

/**
 * Valhalla's line format: Google's encoded polyline with six decimals.
 *
 * @param {string} encoded
 * @returns {Point[]}
 */
function decodePolyline(encoded) {
  /** @type {Point[]} */
  const points = [];
  let latitude = 0;
  let longitude = 0;
  let index = 0;
  while (index < encoded.length) {
    const latitudeStep = readPolylineNumber(encoded, index);
    const longitudeStep = readPolylineNumber(encoded, latitudeStep.next);
    latitude += latitudeStep.value;
    longitude += longitudeStep.value;
    index = longitudeStep.next;
    points.push([latitude / POLYLINE_PRECISION, longitude / POLYLINE_PRECISION]);
  }
  return points;
}

/** @param {Point} from @param {Point} to flat-earth, fine between neighbouring points */
function hopBetween(from, to) {
  const north = (to[0] - from[0]) * METERS_PER_DEGREE;
  const east = (to[1] - from[1]) * METERS_PER_DEGREE * Math.cos((from[0] * Math.PI) / 180);
  const heading = (Math.atan2(east, north) * 180) / Math.PI;
  return { meters: Math.hypot(north, east), heading: (heading + 360) % 360 };
}

const bendDegrees = (heading, nextHeading) => {
  const turn = Math.abs(nextHeading - heading);
  return Math.min(turn, 360 - turn);
};

/**
 * How winding a line is: degrees of bend per kilometre, without the right angles of city streets.
 *
 * @param {Point[]} points
 */
function curviness(points) {
  const hops = points
    .slice(1)
    .map((point, index) => hopBetween(points[index], point))
    .filter((hop) => hop.meters >= MIN_HOP_METERS);
  const bends = hops
    .slice(1)
    .map((hop, index) => bendDegrees(hops[index].heading, hop.heading))
    .filter((bend) => bend <= MAX_BEND_DEGREES);
  const kilometers = hops.reduce((sum, hop) => sum + hop.meters, 0) / 1000;
  return kilometers === 0 ? 0 : bends.reduce((sum, bend) => sum + bend, 0) / kilometers;
}

const cellOf = ([latitude, longitude]) => {
  const scale = METERS_PER_DEGREE * Math.cos((latitude * Math.PI) / 180);
  return {
    row: Math.round((latitude * METERS_PER_DEGREE) / CELL_METERS),
    column: Math.round((longitude * scale) / CELL_METERS),
  };
};

/** @param {number} index */
const withNeighbours = (index) => [index - 1, index, index + 1];

/** @param {Point[]} points @returns {Point[]} the line as evenly dense points, so lengths compare */
function samplesAlong(points) {
  return points.slice(1).flatMap((point, index) => {
    const [latitude, longitude] = points[index];
    const steps = Math.ceil(hopBetween(points[index], point).meters / SAMPLE_METERS);
    return Array.from({ length: steps }, (_, step) => {
      const share = step / steps;
      return /** @type {Point} */ ([
        latitude + (point[0] - latitude) * share,
        longitude + (point[1] - longitude) * share,
      ]);
    });
  });
}

/** @typedef {(place: Point) => boolean} IsAlong whether a place is on a line, or beside it */

/** @param {Point[]} line */
const cellsAlong = (line) =>
  new Set(
    samplesAlong(line).flatMap((sample) => {
      const { row, column } = cellOf(sample);
      return withNeighbours(row).flatMap((nearRow) =>
        withNeighbours(column).map((nearColumn) => `${nearRow}/${nearColumn}`),
      );
    }),
  );

/** @param {Point[]} line @returns {IsAlong} */
function placesAlong(line) {
  /** @type {Set<string> | undefined} */
  let covered;
  return (sample) => {
    // Costly for a long line, so only once it is asked, and once however many roads are compared.
    covered ??= cellsAlong(line);
    const { row, column } = cellOf(sample);
    return covered.has(`${row}/${column}`);
  };
}

/**
 * How much of a line runs along another one, in either direction: from 0 to 1.
 *
 * @param {Point[]} points @param {IsAlong} isAlongOther of `placesAlong`
 */
function sharedPart(points, isAlongOther) {
  const samples = samplesAlong(points);
  return samples.length === 0 ? 0 : samples.filter(isAlongOther).length / samples.length;
}

/**
 * The places of a line, evenly dense, where another one goes elsewhere.
 *
 * @param {Point[]} points @param {IsAlong} isAlongOther of `placesAlong`
 */
function placesApart(points, isAlongOther) {
  return samplesAlong(points).filter((sample) => !isAlongOther(sample));
}

module.exports = { decodePolyline, hopBetween, curviness, placesAlong, sharedPart, placesApart };
