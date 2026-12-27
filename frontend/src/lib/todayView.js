// @ts-check

import { roadKm } from './detour.js';
import { addDays, daysBetween } from './localDates.js';
import { laterBy } from './rainAdvice.js';
import { inheritedSettings, readDays } from './tripDays.js';
import { ESTIMATED_KM_PER_HOUR } from './tripFigures.js';
import { endPlace } from './tripNames.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {import('./tripDays.js').Position} Position */
/** @typedef {ReturnType<typeof readDays>[number]} Reading */
/** @typedef {ReturnType<typeof import('./daySchedule.js').daySchedule>} Schedule */
/** @typedef {{ date: string, minute: number }} Moment where the rider is: 'YYYY-MM-DD', minutes after midnight */
/** @typedef {(ends: { from: Position, to: Position }) => { distanceKm: number, durationSeconds: number } | undefined} WayBetween */
/**
 * @typedef {{
 *   stopId: string, name: string, lat: number, lon: number, state: 'open' | 'done' | 'skipped',
 *   arriveMinute?: number,
 * }} TodayStop
 */
/**
 * Where the rider goes next: a stop, or where the day ends. `isEstimate` where the way there is no known
 * route but longer than the straight line by a rule of thumb. No figures while nobody knows where the day
 * starts.
 *
 * @typedef {{
 *   stopId: string, name: string, lat: number, lon: number,
 *   km?: number, arriveMinute?: number, isEstimate?: boolean,
 * }} NextPlace `stopId` is '' for the end of the day
 */
/**
 * @typedef {{
 *   phase: 'before' | 'riding' | 'rest' | 'over', dayId: string, number: number, count: number,
 *   startsInDays: number, stops: TodayStop[], from?: Position, next?: NextPlace, end?: NextPlace,
 *   isEndOpen: boolean, isLastDay: boolean,
 * }} Today `number` of `count` days; `startsInDays` is 0 once the trip runs; `from` is the last stop that
 *   was ticked, or the start; no `next` on a day of rest, or once every stop is behind and the night is open
 */

/** Who is still up belongs to the evening before. */
const DAY_BEGINS_MINUTE = 4 * 60;
const DAY_MINUTES = 24 * 60;
const MINUTES_PER_HOUR = 60;
const SECONDS_PER_MINUTE = 60;

/** @param {Moment} now @returns {Moment} past 1440 in the small hours */
const onTheRoad = ({ date, minute }) =>
  minute < DAY_BEGINS_MINUTE
    ? { date: addDays(date, -1), minute: minute + DAY_MINUTES }
    : { date, minute };

/** @param {{ passedDays: number, count: number, kind: string }} place @returns {Today['phase']} */
function phaseOf({ passedDays, count, kind }) {
  if (passedDays < 0) return 'before';
  if (passedDays >= count) return 'over';
  return kind === 'rest' ? 'rest' : 'riding';
}

/** What the rider ticks off or leaves out; a place that only shapes the road is neither. @param {Reading['day']} day @returns {TodayStop[]} */
function stopsOf({ stops, done, skippedStops }) {
  const stateOf = (/** @type {string} */ id) => {
    if (done?.includes(id)) return 'done';
    return skippedStops?.includes(id) ? 'skipped' : 'open';
  };
  return stops
    .filter(({ through }) => !through)
    .map(({ id, name, lat, lon }) => ({ stopId: id, name, lat, lon, state: stateOf(id) }));
}

/**
 * The places of a day from its start (0) over each stop to its end, and how far it is from one to another:
 * by the route where it goes from one to the other, else as `wayBetween` knows it, else an estimate.
 *
 * @param {Reading} reading
 * @param {{ checkpoints: any, schedule: any, wayBetween: WayBetween }} known the first two of its route,
 *   undefined while that is not known
 */
function placesOfDay({ day, from, to }, { checkpoints, schedule, wayBetween }) {
  const places = [from, ...day.stops, to];
  // The line of a file knows nothing of the stops.
  const hasRoute = checkpoints?.length === places.length;
  const visitAt = (/** @type {number} */ index) => places[index].visitMinutes ?? 0;

  /** Never back to a place it has passed. @param {number} start @param {number} end */
  function isOnRoute(start, end) {
    const passed = places.slice(start + 1, end);
    return hasRoute && passed.length === end - start - 1 && passed.every(({ through }) => through);
  }

  /** @param {number} start @param {number} end */
  function leg(start, end) {
    if (isOnRoute(start, end)) {
      /** @type {Schedule} */
      const { arrivals } = schedule;
      return {
        km: checkpoints[end].km - checkpoints[start].km,
        minutes: arrivals[end] - arrivals[start] - visitAt(start),
        isEstimate: false,
      };
    }
    const ends = { from: places[start], to: places[end] };
    const way = wayBetween(ends);
    if (way) {
      const minutes = way.durationSeconds / SECONDS_PER_MINUTE;
      return { km: way.distanceKm, minutes, isEstimate: false };
    }
    const km = roadKm(ends.from, ends.to);
    return { km, minutes: (km / ESTIMATED_KM_PER_HOUR) * MINUTES_PER_HOUR, isEstimate: true };
  }
  return { places, visitAt, leg };
}

/**
 * How far each place ahead is from the one before it, and when the rider is there: as it was planned until
 * the first stop is ticked or should have been reached, from then on counted from now.
 *
 * @param {ReturnType<typeof placesOfDay>} placesToday
 * @param {{ start: number, ahead: number[], departMinute: number, minute: number }} way
 */
function arrivalsAt({ visitAt, leg }, { start, ahead, departMinute, minute }) {
  let passed = 0;
  const legs = ahead.map((index, position) => {
    const before = position === 0 ? start : ahead[position - 1];
    const { minutes, ...way } = leg(before, index);
    // At the place the rider is at now, the visit may be over.
    passed += minutes + (position === 0 ? 0 : visitAt(before));
    return { ...way, passed };
  });
  const isAsPlanned = start === 0 && departMinute + Number(legs[0]?.passed) > minute;
  const leavesAt = isAsPlanned ? departMinute : minute;
  return legs.map(({ passed: minutes, ...way }) => ({
    ...way,
    arriveMinute: Math.round(leavesAt + minutes),
  }));
}

/**
 * The stops of a day that is ridden, with where the rider goes next.
 *
 * @param {Trip} trip
 * @param {{ reading: Reading, minute: number } & Parameters<typeof placesOfDay>[1]} known
 * @returns {Pick<Today, 'stops' | 'from' | 'next' | 'end'>}
 */
function ridingDay(trip, { reading, minute, ...known }) {
  const { day, to } = reading;
  const stops = stopsOf(day);
  const placesToday = placesOfDay(reading, known);
  const { places } = placesToday;
  const indexOf = (/** @type {string} */ stopId) => places.findIndex(({ id }) => id === stopId);
  const indexesOf = (/** @type {TodayStop['state']} */ wanted) =>
    stops.filter(({ state }) => state === wanted).map(({ stopId }) => indexOf(stopId));
  const start = Math.max(0, ...indexesOf('done'));
  const ahead = [...indexesOf('open'), ...(to.unknown ? [] : [places.length - 1])];
  const { unknown: isStartUnknown, lat, lon } = places[start];
  const { departMinute } = { ...inheritedSettings(trip, day.id), ...day };
  const figures = isStartUnknown
    ? []
    : arrivalsAt(placesToday, { start, ahead, departMinute, minute });
  const dayEnd = () => /** @type {import('./tripDays.js').Place} */ (endPlace(trip, day.end));
  const placesAhead = ahead.map((index, position) => {
    const { id = '', name = dayEnd().name, ...place } = places[index];
    return { stopId: id, name, lat: place.lat, lon: place.lon, ...figures[position] };
  });
  const [next] = placesAhead;
  const end = placesAhead.find(({ stopId }) => stopId === '');
  return {
    stops: stops.map((stop) => {
      const { arriveMinute } = placesAhead.find(({ stopId }) => stopId === stop.stopId) ?? {};
      return { ...stop, ...(arriveMinute !== undefined && { arriveMinute }) };
    }),
    ...(!isStartUnknown && { from: { lat, lon } }),
    ...(next && { next }),
    ...(end && { end }),
  };
}

/**
 * The day the rider is on: before 04:00 still yesterday's, and before the trip its first.
 *
 * @param {{
 *   trip: Trip, routes: Map<string, import('./tripRoutes.js').DayRoute>, schedules: Map<string, Schedule>,
 *   now: Moment, wayBetween?: WayBetween,
 * }} known `wayBetween` answers a way that is no part of the plan, if it was asked for
 * @returns {Today | undefined} undefined for a trip without a date, and for a clock that is years off (localToday.js)
 */
export function todayView({ trip, routes, schedules, now, wayBetween = () => undefined }) {
  const readings = readDays(trip);
  const count = readings.length;
  if (!trip.startDate || !now.date || count === 0) return undefined;
  const { date, minute } = onTheRoad(now);
  const passedDays = daysBetween(trip.startDate, date);
  const index = Math.min(Math.max(passedDays, 0), count - 1);
  const reading = readings[index];
  const dayId = reading.day.id;
  const phase = phaseOf({ passedDays, count, kind: reading.kind });
  const about = {
    phase,
    dayId,
    number: index + 1,
    count,
    startsInDays: Math.max(0, -passedDays),
    isEndOpen: reading.to.unknown === true,
    isLastDay: index === count - 1,
  };
  if (phase !== 'riding') return { ...about, stops: [] };
  const checkpoints = routes.get(dayId)?.route?.checkpoints;
  const schedule = schedules.get(dayId);
  return { ...about, ...ridingDay(trip, { reading, minute, checkpoints, schedule, wayBetween }) };
}

/**
 * The times of the day as it is ridden: moved by as much as the rider is late or early. Only while no stop
 * is skipped, as the way is another one then.
 *
 * @param {Pick<Today, 'end'>} today @param {NonNullable<Schedule>} schedule as it was planned
 */
export function scheduleNow({ end }, schedule) {
  const planned = Number(schedule.arrivals.at(-1));
  return laterBy(schedule, (end?.arriveMinute ?? planned) - planned);
}

/** From the first day to the last, also on a day of rest. @param {Pick<Today, 'phase'>} today */
export const isUnderWay = ({ phase }) => phase === 'riding' || phase === 'rest';

/** Where a navigation app is to lead, in this order: each stop that is left, and the end of the day. @param {Today} today @returns {Position[]} */
export const placesAhead = ({ stops, end }) =>
  [...stops.filter(({ state }) => state === 'open'), ...(end ? [end] : [])].map(({ lat, lon }) => ({
    lat,
    lon,
  }));
