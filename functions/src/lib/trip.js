// @ts-check
'use strict';

// Reading a trip: which days are ridden, from where to where, and what a day's route is calculated
// from. frontend/src/lib/tripDays.js reads it by the same rule; test/fixtures/trips.js holds both.

const { roundPoint } = require('./plannedRouteResponse');

const DAY_MS = 24 * 60 * 60 * 1000;
const UNKNOWN = Object.freeze({ unknown: true });

/**
 * @typedef {import('./tripSchema').Trip} Trip
 * @typedef {Trip['days'][number]} Day
 * @typedef {Day['end']} End
 * @typedef {{ lat: number, lon: number, name?: string }} KnownPlace
 * @typedef {KnownPlace | { unknown: true }} DayPlace
 * @typedef {'ride' | 'loop' | 'rest' | 'open'} DayKind
 * @typedef {import('./planDay').DayWish} DayWish
 * @typedef {{ dayId: string, kind: DayKind, date?: string, from: DayPlace, to: DayPlace,
 *   lineId?: string, wish?: DayWish }} DayReading rides and loops alone have a route: the rider's own
 *   line, or one calculated from `wish`
 */

/** @param {Trip} trip @param {string} stayId */
const stayOf = ({ stays }, stayId) =>
  /** @type {Trip['stays'][number]} */ (stays.find(({ id }) => id === stayId));

/** @param {End} end */
const stayIdOf = (end) => /** @type {{ stayId?: string }} */ (end).stayId;

/** @param {Trip} trip @param {End} end @returns {DayPlace} where a day arrives */
function arrivalAt(trip, end) {
  if (end.kind === 'open') return UNKNOWN;
  if (end.kind === 'start') return trip.start;
  const { lat, lon } = end.kind === 'stay' ? stayOf(trip, end.stayId) : end;
  return end.kind === 'stay' ? { lat, lon } : { name: end.name, lat, lon };
}

/**
 * Where a day starts: the night before, or where it was slept instead of there. Whoever comes back
 * to a hotel in the evening set out from it.
 *
 * @param {Trip} trip
 * @param {{ nightBefore: End, end: End }} day
 */
function departureFrom(trip, { nightBefore, end }) {
  const arrival = arrivalAt(trip, nightBefore);
  if (nightBefore.kind !== 'stay' || stayIdOf(end) === nightBefore.stayId) return arrival;
  return stayOf(trip, nightBefore.stayId).wakeUpAt ?? arrival;
}

/** @param {DayPlace} place @returns {place is KnownPlace} */
const isKnown = (place) => !('unknown' in place);

/** @param {DayPlace} from @param {DayPlace} to */
function isSamePlace(from, to) {
  const { lat, lon } = /** @type {Partial<KnownPlace>} */ (to);
  return isKnown(from) && from.lat === lat && from.lon === lon;
}

/** @param {Day} day @param {{ from: DayPlace, to: DayPlace }} ends @returns {DayKind} */
function kindOf({ lineId, stops }, { from, to }) {
  const isRound = isSamePlace(from, to);
  if (lineId) return isRound ? 'loop' : 'ride';
  if (!isKnown(from) || !isKnown(to)) return 'open';
  if (isRound) return stops.length === 0 ? 'rest' : 'loop';
  return 'ride';
}

/** @param {{ lat: number, lon: number }} position */
function roundedPosition(position) {
  const [lat, lon] = roundPoint([position.lat, position.lon]);
  return { lat, lon };
}

/**
 * The motorway of a day: its own, or the trip's, which is meant for leaving and reaching home.
 *
 * @param {Day} day
 * @param {{ defaults: Trip['defaults'], isFirst: boolean, isLast: boolean }} place `isFirst` and
 *   `isLast` among the days with a route
 * @returns {Pick<DayWish, 'motorwayKm' | 'motorwayAt'>}
 */
function motorwayOf(day, { defaults, isFirst, isLast }) {
  const motorwayKm = day.motorwayKm ?? (isFirst || isLast ? defaults.motorwayKm : 0);
  if (motorwayKm === 0) return { motorwayKm, motorwayAt: 'start' };
  const usualEnd = isFirst ? 'both' : 'end';
  return { motorwayKm, motorwayAt: day.motorwayAt ?? (isLast ? usualEnd : 'start') };
}

/**
 * All a day's route depends on, and no name, date or id.
 *
 * @param {Day} day
 * @param {{ defaults: Trip['defaults'], places: { lat: number, lon: number }[], isFirst: boolean,
 *   isLast: boolean }} ride
 * @returns {DayWish}
 */
function wishOf(day, { defaults, places, isFirst, isLast }) {
  const ride = {
    places: places.map(roundedPosition),
    avoid: (day.avoid ?? []).map(roundedPosition),
    avoidTolls: day.avoidTolls ?? defaults.avoidTolls ?? false,
    avoidFerries: day.avoidFerries ?? defaults.avoidFerries ?? false,
  };
  if (day.transfer) {
    return { ...ride, motorwayKm: 0, motorwayAt: 'start', curvy: false, transfer: true };
  }
  return {
    ...ride,
    ...motorwayOf(day, { defaults, isFirst, isLast }),
    // The routing server offers a choice of roads between two places only.
    curvy: day.stops.length === 0 && (day.curvy ?? defaults.curvy),
    transfer: false,
  };
}

/** @param {string} date `2027-06-03`, a rider's day and no moment in time @param {number} days */
const dateAfter = (date, days) =>
  new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 'YYYY-MM-DD'.length);

/** @param {{ kind: DayKind }} day */
const hasRoute = ({ kind }) => kind === 'ride' || kind === 'loop';

/**
 * The days of a trip but for the skipped ones, in order.
 *
 * @param {Trip} trip
 * @returns {DayReading[]}
 */
function readDays(trip) {
  const { startDate, start, defaults } = trip;
  const active = trip.days.filter(({ skipped }) => !skipped);
  const days = active.map((day, index) => {
    const from =
      index === 0
        ? start
        : departureFrom(trip, { nightBefore: active[index - 1].end, end: day.end });
    const to = arrivalAt(trip, day.end);
    return { day, from, to, kind: kindOf(day, { from, to }) };
  });
  const ridden = days.filter(hasRoute);
  return days.map((reading, index) => {
    const { day, from, to, kind } = reading;
    const isCalculated = hasRoute(reading) && !day.lineId;
    return {
      dayId: day.id,
      kind,
      ...(startDate && { date: dateAfter(startDate, index) }),
      from,
      to,
      ...(day.lineId && { lineId: day.lineId }),
      ...(isCalculated && {
        wish: wishOf(day, {
          defaults,
          places: /** @type {KnownPlace[]} */ ([from, ...day.stops, to]),
          isFirst: reading === ridden[0],
          isLast: reading === ridden[ridden.length - 1],
        }),
      }),
    };
  });
}

/** @param {Trip} trip the days that have a route, in order */
const routeDays = (trip) => readDays(trip).filter(hasRoute);

module.exports = { readDays, routeDays };
