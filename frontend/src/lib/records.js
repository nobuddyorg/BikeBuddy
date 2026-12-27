// @ts-check

import { distanceKm } from './earthDistance.js';

/** @typedef {import('./lookBack.js').Part} Part */
/** @typedef {[number, number]} LatLon */
/** @typedef {{ kind: import('./lookBackWords.js').RecordKind, value: number, partId: string }} Record `value`: km, metres, metres, degrees per km, or km/h */
/** @typedef {{ km: number, degrees: number }} Turning */

/** Nearer together than this, the points of a recording say more of the receiver than of the road. */
const SPACING_KM = 0.06;
/** The road goes straight on, as far as a receiver can tell. */
const STRAIGHT_DEGREES = 5;
/** A shorter ride is one bend after the other around the block. */
const ENOUGH_KM = 5;
const FULL_TURN = 360;
const HALF_TURN = 180;

const positionOf = (/** @type {LatLon} */ [lat, lon]) => ({ lat, lon });

/** @param {LatLon[]} points */
function legsOf(points) {
  const legs = [];
  let from = points[0];
  for (const to of points) {
    const km = distanceKm(positionOf(from), positionOf(to));
    if (km < SPACING_KM) continue;
    const east = (to[1] - from[1]) * Math.cos((to[0] * Math.PI) / HALF_TURN);
    legs.push({ km, heading: (Math.atan2(east, to[0] - from[0]) * HALF_TURN) / Math.PI });
    from = to;
  }
  return legs;
}

/** To either side, at most half a turn, in whole degrees. @param {number} from @param {number} to */
function degreesBetween(from, to) {
  const difference = Math.abs(to - from);
  return Math.round(Math.min(difference, FULL_TURN - difference));
}

/** @param {LatLon[]} points @returns {Turning} */
function turningOf(points) {
  const legs = legsOf(points);
  const turns = legs
    .slice(1)
    .map(({ heading }, index) => degreesBetween(legs[index].heading, heading));
  return {
    km: legs.reduce((sum, { km }) => sum + km, 0),
    degrees: turns
      .filter((degrees) => degrees > STRAIGHT_DEGREES)
      .reduce((sum, degrees) => sum + degrees, 0),
  };
}

/** Per line, which stays the same one as long as its ride is not read anew. @type {WeakMap<LatLon[], Turning>} */
const known = new WeakMap();

/** @param {LatLon[]} points @returns {Turning} */
function knownTurning(points) {
  const turning = known.get(points) ?? turningOf(points);
  known.set(points, turning);
  return turning;
}

/** How much the road turns per km. @param {Part} part @returns {number | undefined} */
function curviness({ lines }) {
  const turnings = lines.map(knownTurning);
  const km = turnings.reduce((sum, turning) => sum + turning.km, 0);
  const degrees = turnings.reduce((sum, turning) => sum + turning.degrees, 0);
  return km < ENOUGH_KM ? undefined : degrees / km;
}

/** @type {[Record['kind'], (part: Part) => number | undefined][]} */
const VALUES = [
  ['longest', ({ figures }) => figures.km],
  ['highest', ({ figures }) => figures.highestMetres],
  ['climb', ({ figures }) => figures.climbMetres],
  ['curves', curviness],
  ['average', ({ figures }) => figures.averageKmh],
];

/**
 * What stands out among the ridden parts, in the order it is shown. A record needs two parts to compare,
 * and of two that are equal the earlier one has it.
 *
 * What is only planned never counts.
 *
 * @type {(parts: Part[]) => Record[]}
 */
export function recordsOf(parts) {
  const ridden = parts
    .filter(({ kind }) => kind === 'ridden')
    // A collection may be in an order of its own.
    .toSorted((one, other) => one.date.localeCompare(other.date));
  return VALUES.flatMap(([kind, valueOf]) => {
    const values = ridden
      .map((part) => ({ kind, value: valueOf(part) ?? 0, partId: part.id }))
      .filter(({ value }) => value > 0);
    if (values.length < 2) return [];
    return values.reduce((best, next) => (next.value > best.value ? next : best));
  });
}
