// @ts-check

import { distanceKm } from './earthDistance.js';
import { isNearBox, sectionsOf } from './linePicking.js';
import { addDays, daysBetween } from './localDates.js';
import { distanceToSegment } from './routeSection.js';
import { readDays } from './tripDays.js';
import { MAX_DAY_TOURS } from './tripLimits.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {import('./routeSection.js').Point} Point */
/** @typedef {[number, number]} LatLon */
/**
 * @typedef {{ id: string, date: string, parts: LatLon[][] }} RiddenTour `date` is the local one of
 *   its start, 'YYYY-MM-DD', '' where it is not known; `parts` are the segments of its line
 */
/** @typedef {{ dayId: string, tourId: string, kind: 'fits' | 'maybe' }} Match */
/** @typedef {{ parts: Point[][], km: number }} Line on a flat map, in kilometres */
/** @typedef {ReturnType<typeof readDays>[number]} Reading */

const NEAR_KM = 1;
const NEAR_END_KM = 10;
const ENOUGH_STEPS = 60;
// The shorter line is looked at in this many even steps, however many points it has.
const STEPS = 100;
const KM_PER_DEGREE = 111.195;

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DEGREE = 4;
// No clock in use is further from the sun than western China's.
const MOST_MINUTES_FROM_SUN = 240;
/** The clock where the rider was, and a date that is one off. */
const DAYS_OFF = 2;

/**
 * The date of a ride where it began. The device's clock says so, unless the ride was too far away
 * for that: there the sun does, to the hour.
 *
 * @param {{ createdAt: string, longitude: number, offsetMinutes: number }} start `offsetMinutes` is how
 *   far the device's clock was ahead of UTC then
 */
export function rideDate({ createdAt, longitude, offsetMinutes }) {
  const sunMinutes = longitude * MINUTES_PER_DEGREE;
  const isNearby = Math.abs(offsetMinutes - sunMinutes) <= MOST_MINUTES_FROM_SUN;
  const minutes = isNearby
    ? offsetMinutes
    : Math.round(sunMinutes / MINUTES_PER_HOUR) * MINUTES_PER_HOUR;
  return new Date(Date.parse(createdAt) + minutes * MS_PER_MINUTE).toISOString().slice(0, 10);
}

/**
 * Whether a ride may be one of this trip, by its dates alone: only then are both read in full.
 *
 * @param {{ startDate?: string, dayCount: number }} trip @param {{ createdAt?: string }} ride
 */
export function isInReach({ startDate, dayCount }, { createdAt }) {
  if (!startDate || !createdAt) return false;
  const [from, to] = [-DAYS_OFF, dayCount + DAYS_OFF].map((days) => addDays(startDate, days));
  return createdAt >= from && createdAt < to;
}

/** Those nearest to noon of this date first, for the rider to choose from. @template {{ createdAt: string }} T @param {T[]} tours @param {string} date @returns {T[]} */
export function nearestInTime(tours, date) {
  const noon = Date.parse(`${date}T12:00:00Z`);
  const distance = (/** @type {T} */ { createdAt }) => Math.abs(Date.parse(createdAt) - noon);
  return tours.toSorted((one, other) => distance(one) - distance(other));
}

/** True to shape around this latitude. @param {number} aroundLat */
export function flattening(aroundLat) {
  const kmPerDegreeEast = KM_PER_DEGREE * Math.cos((aroundLat * Math.PI) / 180);
  return (/** @type {LatLon} */ [lat, lon]) => ({
    x: lon * kmPerDegreeEast,
    y: lat * KM_PER_DEGREE,
  });
}

/** Each way from one point to the next; between two parts there is none. @param {Point[][]} parts */
const legsOf = (parts) =>
  parts.flatMap((part) =>
    part.slice(1).map((to, index) => {
      const from = part[index];
      return { from, to, km: Math.hypot(to.x - from.x, to.y - from.y) };
    }),
  );

/** @param {Point[][]} parts @returns {Line} */
const lineOf = (parts) => ({ parts, km: legsOf(parts).reduce((sum, { km }) => sum + km, 0) });

/** The middle of each step along a line, so that long straight legs count as much as winding ones. @param {Line} line */
function placesAlong({ parts, km: totalKm }) {
  /** @type {Point[]} */
  const places = [];
  // A line that stays in one place has no steps.
  if (totalKm === 0) return places;
  const nextKm = () => ((places.length + 0.5) / STEPS) * totalKm;
  let passedKm = 0;
  for (const { from, to, km } of legsOf(parts)) {
    while (nextKm() <= passedKm + km) {
      const share = (nextKm() - passedKm) / km;
      places.push({ x: from.x + share * (to.x - from.x), y: from.y + share * (to.y - from.y) });
    }
    passedKm += km;
  }
  return places;
}

/** How many of its steps run along the other line. @param {Line} shorter @param {Line} longer */
function stepsAlong(shorter, longer) {
  const sections = longer.parts.flatMap(sectionsOf);
  const isNear = (/** @type {Point} */ point) =>
    sections.some(
      ({ points, box }) =>
        isNearBox({ box, point, reach: NEAR_KM }) &&
        points.slice(1).some((to, index) => distanceToSegment(point, points[index], to) <= NEAR_KM),
    );
  return placesAlong(shorter).filter(isNear).length;
}

const positionOf = (/** @type {LatLon} */ [lat, lon]) => ({ lat, lon });

/** @param {LatLon[]} points @returns {any[]} */
const endsOf = (points) => [points[0], points[points.length - 1]].map(positionOf);

/** @param {any[]} ends @param {any[]} rideEnds */
const isFromEndToEnd = (ends, rideEnds) =>
  ends.every((end, index) => !end.unknown && distanceKm(end, rideEnds[index]) <= NEAR_END_KM);

/** Whether a ride goes where the day goes, whichever way round, and `kmSteps`: more for more of the day's line. @param {{ planned: Line, ends: any[] }} day @param {{ ridden: Line, rideEnds: any[] }} ride */
function compare({ planned, ends }, { ridden, rideEnds }) {
  const [shorter, longer] = [planned, ridden].sort((one, other) => one.km - other.km);
  const steps = stepsAlong(shorter, longer);
  const belongs = steps >= ENOUGH_STEPS || isFromEndToEnd(ends, rideEnds);
  return { belongs, kmSteps: steps * shorter.km };
}

/** @param {Reading} reading @param {{ date: string, outline?: LatLon[] }} about no `outline` for a day of rest, or while the route is missing */
function plannedDay({ day, from, to }, { date, outline = [] }) {
  return {
    dayId: day.id,
    date,
    tourIds: day.tourIds ?? [],
    outline,
    ends: outline.length > 0 ? endsOf(outline) : [from, to],
  };
}

/** The day a ride belongs to, or none. @param {RiddenTour} tour @param {ReturnType<typeof plannedDay>[]} days */
function matchOf({ id, date, parts }, days) {
  const points = parts.flat();
  const flatten = flattening(points[0][0]);
  const ridden = lineOf(parts.map((part) => part.map(flatten)));
  const rideEnds = endsOf(points);
  const matches = days.flatMap(({ dayId, date: plannedDate, outline, ends }) => {
    const daysOff = Math.abs(daysBetween(plannedDate, date));
    if (daysOff > 1) return [];
    const planned = lineOf([outline.map(flatten)]);
    const { belongs, kmSteps } = compare({ planned, ends }, { ridden, rideEnds });
    return belongs ? [{ dayId, tourId: id, daysOff, kmSteps }] : [];
  });
  return matches
    .sort((one, other) => one.daysOff - other.daysOff || other.kmSteps - one.kmSteps)
    .slice(0, 1);
}

/**
 * Which rides belong to which day: on the same date, with at least 60 % of the shorter line within 1 km of
 * the other, or start and end within 10 km. One date off is a 'maybe', and only for a day that has no ride
 * yet and none that fits. The ride that follows the day's line the longest comes first, a ride is offered
 * for one day only, and no more than the day still holds.
 *
 * @type {(known: {
 *   trip: Trip, dates: Map<string, string>, routes: Map<string, import('./tripRoutes.js').DayRoute>, tours: RiddenTour[],
 * }) => Match[]} `tours` without those that are in a trip already
 */
export function matchTours({ trip, dates, routes, tours }) {
  const days = readDays(trip).flatMap((reading) => {
    const { id } = reading.day;
    const [date, outline] = [dates.get(id), routes.get(id)?.route?.outline];
    return date ? [plannedDay(reading, { date, outline })] : [];
  });
  const matches = tours
    .filter(({ date, parts }) => date && parts.some(({ length }) => length > 0))
    .flatMap((tour) => matchOf(tour, days));
  return days.flatMap(({ dayId, tourIds }) => {
    const ofDay = matches
      .filter((match) => match.dayId === dayId)
      .sort((one, other) => other.kmSteps - one.kmSteps);
    const fitting = ofDay.filter(({ daysOff }) => daysOff === 0);
    const isEmpty = tourIds.length + fitting.length === 0;
    const kind = /** @type {Match['kind']} */ (isEmpty ? 'maybe' : 'fits');
    return (isEmpty ? ofDay : fitting)
      .slice(0, MAX_DAY_TOURS - tourIds.length)
      .map(({ tourId }) => ({ dayId, tourId, kind }));
  });
}

/** @typedef {{ id: string, outline?: LatLon[] }} Plan one without a route has no outline */

/**
 * How far a ride follows a planned route, by the measure for a day of a trip. No date narrows it down
 * here, so the route has to be ridden, not only a piece of it: every ride from home begins like a round
 * trip from there, and also ends where that does.
 *
 * @param {LatLon[]} outline @param {LatLon[][]} parts
 */
function followPlan(outline, parts) {
  const points = parts.flat();
  const flatten = flattening(points[0][0]);
  const [planned, ridden] = [[outline], parts].map((line) =>
    lineOf(line.map((part) => part.map(flatten))),
  );
  const steps = stepsAlong(planned, ridden);
  const ends = endsOf(outline);
  const leadsAway = distanceKm(ends[0], ends[1]) > 2 * NEAR_END_KM;
  const belongs = steps >= ENOUGH_STEPS || (leadsAway && isFromEndToEnd(ends, endsOf(points)));
  return { belongs, kmSteps: steps * planned.km };
}

/** Each ride with each planned route it may have been, the longest way along one first. @param {Plan[]} plans @param {RiddenTour[]} tours */
function ridesAlong(plans, tours) {
  const ridden = tours.filter(({ parts }) => parts.flat().length > 0);
  return plans
    .filter(({ outline }) => outline?.length)
    .flatMap(({ id: planId, outline }) =>
      ridden.map(({ id: tourId, parts }) => ({
        planId,
        tourId,
        ...followPlan(/** @type {LatLon[]} */ (outline), parts),
      })),
    )
    .filter(({ belongs }) => belongs)
    .sort((one, other) => other.kmSteps - one.kmSteps);
}

/** @typedef {ReturnType<typeof ridesAlong>[number]} Pair */

/** @param {'planId' | 'tourId'} key @returns {(pair: Pair, index: number, pairs: Pair[]) => boolean} */
const isFirstWith = (key) => (pair, index, pairs) =>
  pairs.findIndex((other) => other[key] === pair[key]) === index;

/**
 * Which rides were a planned route, whatever their date: for a ride the route it follows the longest, and
 * for a route the ride that follows it the longest.
 *
 * @param {Plan[]} plans @param {RiddenTour[]} tours
 * @returns {{ planId: string, tourId: string }[]} each route and each ride at most once
 */
export const matchPlans = (plans, tours) =>
  ridesAlong(plans, tours)
    .filter(isFirstWith('tourId'))
    .filter(isFirstWith('planId'))
    .map(({ planId, tourId }) => ({ planId, tourId }));

/** The rides that may have been this route, the one that follows it the longest first. @param {Plan} plan @param {RiddenTour[]} tours */
export const ridesOfPlan = (plan, tours) => ridesAlong([plan], tours).map(({ tourId }) => tourId);
