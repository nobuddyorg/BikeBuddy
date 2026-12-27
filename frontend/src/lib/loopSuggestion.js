// @ts-check

import { distanceKm } from './earthDistance.js';
import { shareRidden, shareTwice } from './loopRoads.js';
import { proposed } from './tripOperations.js';

/** @typedef {import('./tripDays.js').Position} Position */
/** @typedef {{ points: [number, number][], distanceKm: number, durationSeconds: number, hasFerry: boolean }} LoopRoute as `requestRoute` answers it */
/** @typedef {{ bearing: number, stops: (Position & { through?: true })[] }} LoopWish what to ask a route through */
/** @typedef {LoopWish & { route: LoopRoute, twiceShare: number, riddenShare: number }} Loop shares of its length: ridden twice, and ridden on earlier rides */

/** The hours a rider can wish for. */
export const LOOP_HOURS = [2, 3, 5];

/** How far to ask one can get, for a loop of so many hours. @param {number} hours */
export const reachMinutes = (hours) => Math.round(hours * 60 * 0.3);

const DIRECTIONS = [0, 120, 240];
/** A loop leads through a place on either side of its direction. */
const SIDES = [-30, 30];
const BESIDE_DEGREES = 8;

const SECONDS_PER_HOUR = 3600;
const MOST_OFF = 0.2;
const MOST_PERCENT_TWICE = 50;

/** In whole degrees clockwise from north, near enough for places an hour apart. @param {Position} from @param {Position} to */
function bearingOf(from, to) {
  const east = (to.lon - from.lon) * Math.cos((from.lat * Math.PI) / 180);
  return Math.round((Math.atan2(east, to.lat - from.lat) * 180) / Math.PI);
}

/** @param {number} one @param {number} other in degrees, whichever way round */
const turnBetween = (one, other) => Math.abs(((one - other + 540) % 360) - 180);

/**
 * At most three loops in different directions; `ring` is how far one gets, as `requestReach` answers it.
 * A direction without a road, as towards the sea, is left out.
 *
 * @param {[number, number][]} ring @param {Position} hotel @returns {LoopWish[]}
 */
export function loopWishes(ring, { lat, lon }) {
  const hotel = { lat, lon };
  const places = ring
    .map(([lat, lon]) => ({ lat, lon }))
    .map((place) => ({
      place,
      bearing: bearingOf(hotel, place),
      km: distanceKm(hotel, place),
    }))
    .sort((one, other) => other.km - one.km);
  return DIRECTIONS.flatMap((bearing) => {
    const through = SIDES.flatMap((side) => {
      const outermost = places.find(
        (one) => turnBetween(one.bearing, bearing + side) <= BESIDE_DEGREES,
      );
      return outermost ? [{ ...outermost.place, through: /** @type {const} */ (true) }] : [];
    });
    if (through.length < SIDES.length) return [];
    return [{ bearing, stops: [hotel, ...through, hotel] }];
  });
}

/** As coarse as it is said, so that what the rider knows can still decide. @param {number} share */
const inTenths = (share) => Math.round(share * 10);

/**
 * The loops worth offering, the best first: as long as wished, give or take a fifth, without a ferry, and
 * at most half of it there and back on one road. `ridden` are the outlines of earlier rides.
 *
 * @param {(LoopWish & { route: LoopRoute })[]} routes
 * @param {{ hours: number, ridden: [number, number][][] }} wish
 * @returns {Loop[]}
 */
export function goodLoops(routes, { hours, ridden }) {
  const wishedSeconds = hours * SECONDS_PER_HOUR;
  const isAsLongAsWished = (/** @type {LoopRoute} */ { durationSeconds }) =>
    Math.abs(durationSeconds - wishedSeconds) <= MOST_OFF * wishedSeconds;
  return routes
    .filter(({ route }) => !route.hasFerry && isAsLongAsWished(route))
    .map((loop) => ({ ...loop, twiceShare: shareTwice(loop.route.points) }))
    .filter(({ twiceShare }) => Math.round(100 * twiceShare) <= MOST_PERCENT_TWICE)
    .map((loop) => ({ ...loop, riddenShare: shareRidden(loop.route.points, ridden) }))
    .sort(
      (one, other) =>
        inTenths(one.twiceShare) - inTenths(other.twiceShare) ||
        one.riddenShare - other.riddenShare,
    );
}

/**
 * Which other length to try where there is no loop of this one: the nearest that was not tried yet,
 * the longer one first, as there are more roads farther away. None if all were.
 *
 * @param {number[]} triedHours the last one last @returns {number | undefined}
 */
export function hoursToTry(triedHours) {
  const last = LOOP_HOURS.indexOf(triedHours[triedHours.length - 1]);
  return [...LOOP_HOURS.slice(last), ...LOOP_HOURS.toReversed()].find(
    (hours) => !triedHours.includes(hours),
  );
}

/**
 * Makes a day of rest this loop: over the same places and with the settings it was found with, or the
 * day would take other roads.
 *
 * @param {import('./tripDays.js').Trip} trip
 * @param {{ dayId: string, stops: LoopWish['stops'], newId: () => string }} loop `stops` from hotel to hotel
 */
export function takeLoop(trip, { dayId, stops, newId }) {
  const places = stops
    .slice(1, -1)
    .map(({ lat, lon }) => ({ id: newId(), name: '', lat, lon, through: true }));
  return proposed(trip, {
    kind: 'setDayVariants',
    dayId,
    plan: { stops: places, motorwayKm: 0, curvy: false },
    planB: trip.days.find(({ id }) => id === dayId)?.planB,
  });
}
