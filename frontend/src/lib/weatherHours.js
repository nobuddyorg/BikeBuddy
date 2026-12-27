// @ts-check

// The weather at a place and an hour, out of what Open-Meteo answers (https://open-meteo.com/en/docs).

import { distanceKm } from './earthDistance.js';
import { addDays } from './localDates.js';

/** @typedef {import('./earthDistance.js').Position} Position */
/** @typedef {import('./tripDays.js').Unknown} Unknown */
/**
 * Rain, chance, gusts and code are those of the hour the minute lies in, the others of the nearest full
 * hour. What is optional is missing where nobody forecasts it. The code is one of rain where rain is likely:
 * the service may call such an hour clear.
 *
 * @typedef {{
 *   temperature: number, feelsLike?: number, rainMm: number, rainChance?: number, gusts?: number,
 *   code: number, visibility?: number, isDay: boolean,
 * }} Hour in °C, mm, %, km/h, WMO code and metres
 */
/**
 * `indexes` finds the entry of a full hour by what the clock at the place shows, 'YYYY-MM-DDTHH:00'.
 *
 * @typedef {{
 *   place: Position, clockAt: (ms: number) => string, utcOffsetMinutes: number,
 *   hourly: Record<string, any[]>, indexes: Map<string, number>,
 * }} PlaceForecast
 */
/** @typedef {Map<string, PlaceForecast>} Forecast by `placeKey`; two are one as `new Map([...older, ...newer])` */
/** @typedef {(position: Position, minute: number) => boolean | 'unknown'} RainAt `minute` counts from midnight of the day it was made for, past 1440 into the night */

/** About a kilometre: nobody outside learns more of a place than this. */
const PLACE_DECIMALS = 2;
/** Further away it is the weather of somewhere else. */
const NEAR_KM = 30;
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
const MINUTE_MS = 60_000;
const HOUR_MS = MINUTES_PER_HOUR * MINUTE_MS;
const NOON = 720;
const CLOCK_LENGTH = 'YYYY-MM-DDTHH:MM'.length;
const WET_MM = 0.2;
const WET_CHANCE = 50;
/** WMO codes: from drizzle on something falls. */
const FALLING_CODE = 51;
const RAIN_CODE = 61;

/** @type {Unknown} */
const UNKNOWN = { unknown: true };

/** As it is asked for, and what it is kept by. @param {Position} place */
export const placeKey = ({ lat, lon }) =>
  [lat, lon].map((degrees) => Number(degrees.toFixed(PLACE_DECIMALS))).join(',');

/** @param {string} key @returns {Position} */
function placeOfKey(key) {
  const [lat, lon] = key.split(',').map(Number);
  return { lat, lon };
}

const msOfClock = (/** @type {string} */ clock) => Date.parse(`${clock}Z`);
const clockOfMs = (/** @type {number} */ ms) => new Date(ms).toISOString().slice(0, CLOCK_LENGTH);

/**
 * What the clock at a place shows at a moment, 'YYYY-MM-DDTHH:MM'.
 *
 * @param {{ timezone?: string, utcOffsetMinutes: number }} place
 * @returns {(ms: number) => string}
 */
function clockOf({ timezone, utcOffsetMinutes }) {
  const withoutChange = (/** @type {number} */ ms) => clockOfMs(ms + utcOffsetMinutes * MINUTE_MS);
  if (!timezone) return withoutChange;
  /** @type {Intl.DateTimeFormatOptions} */
  const options = {
    timeZone: timezone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  };
  try {
    // Swedish writes a date as '2027-03-28 03:00'.
    const format = new Intl.DateTimeFormat('sv-SE', options);
    return (ms) => format.format(ms).replace(' ', 'T');
  } catch {
    // An older browser does not know a zone that was renamed since.
    return withoutChange;
  }
}

/**
 * The service writes all hours with the offset of today, also those behind a change to or from summer
 * time (https://open-meteo.com/en/docs, "timezone"): here they get what the clock really shows.
 *
 * @param {{ time: string[], utcOffsetMinutes: number, clockAt: (ms: number) => string }} hours
 */
function indexByClock({ time, utcOffsetMinutes, clockAt }) {
  const msOf = (/** @type {string} */ text) => msOfClock(text) - utcOffsetMinutes * MINUTE_MS;
  const isAsWritten = [time[0], time[time.length - 1]].every(
    (text) => clockAt(msOf(text)) === text,
  );
  const clocks = isAsWritten ? time : time.map((text) => clockAt(msOf(text)));
  /** @type {Map<string, number>} */
  const indexes = new Map();
  clocks.forEach((clock, index) => {
    // An hour that the clock leaves out in spring ends when the next one does.
    const before = clockOfMs(msOfClock(clock) - HOUR_MS);
    if (index > 0 && !indexes.has(before)) indexes.set(before, index);
    if (!indexes.has(clock)) indexes.set(clock, index);
  });
  return indexes;
}

/** @param {any} answered of one place @param {string} key @returns {PlaceForecast} */
function readPlace({ utc_offset_seconds: offsetSeconds, timezone, hourly }, key) {
  const utcOffsetMinutes = offsetSeconds / SECONDS_PER_MINUTE;
  const clockAt = clockOf({ timezone, utcOffsetMinutes });
  const indexes = indexByClock({ time: hourly.time, utcOffsetMinutes, clockAt });
  return { place: placeOfKey(key), clockAt, utcOffsetMinutes, hourly, indexes };
}

/**
 * @param {any} answer an object for one place, a list for several, in the order they were asked in:
 *   the positions in it are those of the service's grid
 * @param {string[]} keys the places as they were asked for, by `placeKey`
 * @returns {Forecast}
 */
export const readForecast = (answer, keys) =>
  new Map(
    [answer].flat().map((answered, index) => [keys[index], readPlace(answered, keys[index])]),
  );

/** @param {Forecast} forecast @param {Position} place @returns {PlaceForecast | undefined} */
function nearest(forecast, place) {
  let found;
  let closestKm = NEAR_KM;
  for (const candidate of forecast.values()) {
    const km = distanceKm(place, candidate.place);
    if (km >= closestKm) continue;
    closestKm = km;
    found = candidate;
  }
  return found;
}

/** The entry of a full hour, counted from midnight of the date. @param {PlaceForecast} near @param {{ date: string, hour: number }} at */
function entryAt({ hourly, indexes }, { date, hour }) {
  const day = addDays(date, Math.floor(hour / HOURS_PER_DAY));
  // An hour that is not in the forecast has no index, and nothing stands there.
  const index = Number(indexes.get(`${day}T${String(hour % HOURS_PER_DAY).padStart(2, '0')}:00`));
  /** @param {string} field @returns {number | null} */
  return (field) => hourly[field][index] ?? null;
}

/**
 * How many minutes the clock at the place is ahead of UTC then: another number behind a change to or
 * from summer time.
 *
 * @param {{ forecast: Forecast, place: Position, date: string, minute?: number }} moment as `hoursAt`
 *   takes it, noon without a minute
 * @returns {number | undefined} nothing where no forecast is near
 */
export function utcOffsetAt({ forecast, place, date, minute = NOON }) {
  const near = nearest(forecast, place);
  if (!near) return undefined;
  const { utcOffsetMinutes, clockAt } = near;
  const shownMs = msOfClock(`${date}T00:00`) + minute * MINUTE_MS;
  const offsetAt = (/** @type {number} */ ms) => (msOfClock(clockAt(ms)) - ms) / MINUTE_MS;
  // Today's offset may miss the moment by an hour, which is only on the other side of a change right beside it.
  return offsetAt(shownMs - offsetAt(shownMs - utcOffsetMinutes * MINUTE_MS) * MINUTE_MS);
}

/**
 * The weather where the rider is, at the minute of the day they are there.
 *
 * @param {{ forecast: Forecast, place: Position, date: string, minute: number }} moment `date` is
 *   'YYYY-MM-DD', `minute` that of the clock at the place, past 1440 into the night
 * @returns {Hour | Unknown} unknown also where one of temperature, rain and code is missing
 */
export function hoursAt({ forecast, place, date, minute }) {
  const near = nearest(forecast, place);
  if (!near) return UNKNOWN;
  // A sum is written down when its hour is over.
  const during = entryAt(near, { date, hour: Math.floor(minute / MINUTES_PER_HOUR) + 1 });
  const around = entryAt(near, { date, hour: Math.round(minute / MINUTES_PER_HOUR) });
  const [temperature, rainMm, code] = [
    around('temperature_2m'),
    during('precipitation'),
    during('weather_code'),
  ];
  if (temperature === null || rainMm === null || code === null) return UNKNOWN;
  const rainChance = during('precipitation_probability');
  const isRainLikely = rainMm >= WET_MM || Number(rainChance) >= WET_CHANCE;
  const optional = {
    feelsLike: around('apparent_temperature'),
    rainChance,
    gusts: during('wind_gusts_10m'),
    visibility: around('visibility'),
  };
  return {
    temperature,
    rainMm,
    code: isRainLikely && code < FALLING_CODE ? RAIN_CODE : code,
    isDay: around('is_day') === 1,
    ...Object.fromEntries(Object.entries(optional).filter(([, value]) => value !== null)),
  };
}

/** Whether a rider gets wet in this hour: as its symbol says, so that the two never contradict each other. @param {Pick<Hour, 'code'>} hour */
export const isWet = ({ code }) => code >= FALLING_CODE;

/**
 * Rain by place and minute out of the hourly values. The rain map answers the same out of its pictures.
 *
 * @param {{ forecast: Forecast, date: string }} day
 * @returns {RainAt}
 */
export const rainFromHours =
  ({ forecast, date }) =>
  (place, minute) => {
    const hour = hoursAt({ forecast, place, date, minute });
    return 'unknown' in hour ? 'unknown' : isWet(hour);
  };
