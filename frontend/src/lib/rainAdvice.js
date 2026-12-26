// @ts-check

import { bestDeparture, EARLIEST_MINUTE } from './bestDeparture.js';
import { lastMinute } from './bookingFit.js';
import { dangersIn, weatherWarnings } from './dayWeather.js';
import { reachOf } from './forecastReach.js';
import { forecastsDisagree, rainByTheHour, rainInEither, rainOnRoute } from './rainOnRoute.js';
import { sunTimes } from './sunTimes.js';
import { stayIdOf } from './tripDays.js';
import { positionsOn } from './wayInTime.js';
import { rainFromHours, utcOffsetAt } from './weatherHours.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {import('./weatherHours.js').RainAt} RainAt */
/** @typedef {ReturnType<typeof import('./daySchedule.js').daySchedule>} Schedule */
/**
 * What `readTrip` answers of the open trip, its forecast, and the rider's date and minute of the day;
 * `rainSeen` is where the rain map has it, for the one day whose pictures were looked at.
 *
 * @typedef {{
 *   trip: Trip, readings: Map<string, ReturnType<typeof import('./tripDays.js').readDays>[number]>,
 *   routes: import('./dayTimes.js').Routes, schedules: import('./dayTimes.js').Schedules,
 *   dates: Map<string, string>, arrivals: Map<string, unknown>,
 *   forecast: import('./weatherHours.js').Forecast, today: string, nowMinute: number,
 *   rainSeen?: { dayId: string, date: string } & Parameters<typeof rainByTheHour>[0],
 * }} KnownTrip
 */

const EVENING_MINUTE = 18 * 60;

/** The same day begun so many minutes later. @param {Schedule} schedule @param {number} minutes @returns {Schedule} */
export const laterBy = ({ parts, arrivals }, minutes) => ({
  parts: parts.map((part) => ({
    ...part,
    fromMinute: part.fromMinute + minutes,
    toMinute: part.toMinute + minutes,
  })),
  arrivals: arrivals.map((minute) => minute + minutes),
});

/** Route and times of a day, nothing as long as one of them is not known. @param {string} dayId @param {KnownTrip} known */
export function wayOf(dayId, { routes, schedules }) {
  const [route, schedule] = [routes.get(dayId)?.route, schedules.get(dayId)];
  return route && schedule ? { route, schedule } : undefined;
}

/** Whether the day has a date, and the rider is still to leave on it. @param {string} dayId @param {KnownTrip} known */
export function isToCome(dayId, { trip, dates, schedules, today, nowMinute }) {
  const date = dates.get(dayId) ?? '';
  const departMinute = schedules.get(dayId)?.arrivals[0] ?? trip.defaults.departMinute;
  return date > today || (date === today && departMinute > nowMinute);
}

/** Of the hotel that is reached on this day. @param {string} dayId @param {KnownTrip} known */
function checkInEnd(dayId, { trip, readings, arrivals }) {
  if (!arrivals.has(dayId)) return Infinity;
  const stayId = stayIdOf(/** @type {any} */ (readings.get(dayId)).day);
  const stay = trip.stays.find(({ id }) => id === stayId);
  const { checkInUntilMinute, checkInFromMinute } = /** @type {any} */ (stay);
  return checkInUntilMinute === undefined
    ? Infinity
    : lastMinute(checkInUntilMinute, checkInFromMinute);
}

/** Where and when the day ends: in the dark nobody is to arrive because of advice. @param {{ route: any, date: string }} ride @param {import('./weatherHours.js').Forecast} forecast */
function sunsetOf({ route, date }, forecast) {
  const place = positionsOn(route)(route.distanceKm);
  // In the evening, as the clock may have changed in the night before.
  const utcOffsetMinutes = utcOffsetAt({ forecast, place, date, minute: EVENING_MINUTE });
  if (utcOffsetMinutes === undefined) return -Infinity;
  return sunTimes({ ...place, date, utcOffsetMinutes }).setMinute ?? Infinity;
}

/** By the hourly values, and by the pictures of the rain map where the rider has looked at them. @param {string} dayId @param {{ known: KnownTrip, way: import('./wayInTime.js').Way, date: string }} ride */
function rainOf(dayId, { known: { forecast, rainSeen }, way, date }) {
  const byHours = rainFromHours({ forecast, date });
  if (rainSeen?.dayId !== dayId || rainSeen.date !== date) {
    return { rainAt: byHours, isDisputed: false };
  }
  return {
    rainAt: rainInEither(rainByTheHour(rainSeen, byHours), byHours),
    isDisputed: forecastsDisagree({ ...way, rainAt: rainSeen.rainAt, forecast, date }),
  };
}

/**
 * What the rain means for a day: where it falls on the way, and whether another start spares it.
 *
 * @param {string} dayId
 * @param {KnownTrip} known
 * @returns {{ rain: import('./rainOnRoute.js').Rain, looksDry: boolean, isDisputed: boolean,
 *   better?: import('./bestDeparture.js').Departure } | { none: true }} nothing without a route, for a
 *   day that is over, and where the forecast is a trend
 */
export function rainAdvice(dayId, known) {
  const { dates, forecast, today, nowMinute } = known;
  const [way, date] = [wayOf(dayId, known), dates.get(dayId)];
  if (!way || !date || reachOf({ date, today }) !== 'near') return { none: true };
  const { route, schedule } = way;
  const ahead = { ...way, ...(date === today && { sinceMinute: nowMinute }) };
  const [departMinute, arriveMinute] = [schedule.arrivals[0], Number(schedule.arrivals.at(-1))];
  if (date === today && arriveMinute <= nowMinute) return { none: true };

  const { rainAt, isDisputed } = rainOf(dayId, { known, way: ahead, date });
  const rain = rainOnRoute({ ...ahead, rainAt });
  const looksDry = rain.spells.length === 0 && rain.unknownMinutes === 0;
  if (!isToCome(dayId, known)) return { rain, looksDry, isDisputed };
  const best = bestDeparture({
    departMinute,
    ...(date === today && { earliest: Math.max(EARLIEST_MINUTE, nowMinute) }),
    latestArrival: Math.min(sunsetOf({ route, date }, forecast), checkInEnd(dayId, known)),
    scheduleFor: (minute) => laterBy(schedule, minute - departMinute),
    route,
    rainAt,
    dangersOf: (at) => dangersIn(weatherWarnings({ route, schedule: at, forecast, date })),
  });
  return { rain, looksDry, isDisputed, ...(!('none' in best) && { better: best }) };
}
