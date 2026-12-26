// @ts-check

import { reachOf } from './forecastReach.js';
import { hoursAt, isWet } from './weatherHours.js';
import { highestKm } from './weatherPlaces.js';
import { minuteAtKm, positionsOn, stepsOf } from './wayInTime.js';

/** @typedef {import('./weatherHours.js').Hour} Hour */
/** @typedef {import('./weatherHours.js').Forecast} Forecast */
/** @typedef {import('./weatherWords.js').WeatherWarning} WeatherWarning */
/** @typedef {import('./tripDays.js').Position} Position */
/** @typedef {import('./wayInTime.js').Way} Way */
/** @typedef {Way & { forecast: Forecast, date: string }} DayWay */
/** @typedef {{ minute: number, place: Position }} Moment */

const GUSTY_KMH = 50;
const STORM_KMH = 70;
const SLIPPERY_DEGREES = 3;
const FREEZING_DEGREES = 0;
const HOT_DEGREES = 35;
const FOG_METRES = 1000;
/** WMO codes: with thunder from here on. */
const THUNDER_CODE = 95;
/** Freezing drizzle and rain, snow, snow showers. */
const ICE_CODES = [56, 57, 66, 67, 71, 73, 75, 77, 85, 86];

/** Without a ride, the time somebody is out of the hotel. */
const REST_MINUTES = [10, 12, 14, 16, 18].map((hour) => hour * 60);

/** What of the warnings is no comfort question. */
export const DANGEROUS = ['storm', 'thunderstorm', 'ice', 'slippery', 'frost'];

/** @param {WeatherWarning[]} warnings */
export const dangersIn = (warnings) =>
  warnings.filter(({ kind }) => DANGEROUS.includes(kind)).length;

/** @param {{ forecast: Forecast, date: string }} day @param {Moment[]} moments @returns {(Hour & { minute: number })[]} those that are known */
const hoursOf = ({ forecast, date }, moments) =>
  moments.flatMap(({ minute, place }) => {
    const hour = hoursAt({ forecast, place, date, minute });
    return 'unknown' in hour ? [] : [{ ...hour, minute }];
  });

const momentsOf = (/** @type {Way} */ way) =>
  stepsOf(way).map(({ fromMinute: minute, place }) => ({ minute, place }));

/** A day of rest, nothing without a place. @param {Position} [place] @returns {Moment[]} */
const momentsAt = (place) => (place ? REST_MINUTES.map((minute) => ({ minute, place })) : []);

/** The hour the rider is at the highest point, none where no height or no forecast is known, and once they were there. @param {DayWay} way */
function highestHour({ schedule, route, sinceMinute = -Infinity, ...day }) {
  const km = highestKm(route);
  const isRidden = km !== undefined && schedule.parts.length > 0;
  const moments = isRidden
    ? [{ minute: minuteAtKm(schedule, km), place: positionsOn(route)(km) }]
    : [];
  return hoursOf(day, moments).filter(({ minute }) => minute >= sinceMinute);
}

/**
 * What the rider has to be warned of on the way, the most serious first.
 *
 * @param {DayWay} way
 * @returns {WeatherWarning[]}
 */
export function weatherWarnings(way) {
  const hours = hoursOf(way, momentsOf(way));
  const gusts = Math.max(...hours.map((hour) => hour.gusts ?? 0));
  const feelsLike = Math.max(...hours.map((hour) => hour.feelsLike ?? -Infinity));
  /** @param {'thunderstorm' | 'ice' | 'frost' | 'fog'} kind @param {(hour: Hour) => boolean} isSo @returns {WeatherWarning[]} */
  const firstTime = (kind, isSo) => {
    const first = hours.find(isSo);
    return first ? [{ kind, minute: first.minute }] : [];
  };
  const ice = firstTime('ice', ({ code }) => ICE_CODES.includes(code));
  // Who is told of ice knows that it may be slippery.
  const slippery = highestHour(way)
    .filter(({ temperature }) => temperature <= SLIPPERY_DEGREES && ice.length === 0)
    .map(({ temperature }) => ({ kind: /** @type {const} */ ('slippery'), temperature }));
  const isTold = ice.length > 0 || slippery.length > 0;
  return [
    ...(gusts >= STORM_KMH ? [{ kind: /** @type {const} */ ('storm'), gusts }] : []),
    ...firstTime('thunderstorm', ({ code }) => code >= THUNDER_CODE),
    ...ice,
    ...slippery,
    ...firstTime('frost', ({ temperature }) => temperature <= FREEZING_DEGREES && !isTold),
    ...firstTime('fog', ({ visibility = Infinity }) => visibility < FOG_METRES),
    ...(feelsLike >= HOT_DEGREES
      ? [{ kind: /** @type {const} */ ('heat'), temperature: feelsLike }]
      : []),
    ...(gusts >= GUSTY_KMH && gusts < STORM_KMH
      ? [{ kind: /** @type {const} */ ('gusty'), gusts }]
      : []),
  ];
}

/** The temperature is that of the middle of the day, the sky too, unless something falls: then the worst of it. @param {(Hour & { minute: number })[]} hours @param {number} middle */
function oneHour(hours, middle) {
  const awayFrom = (/** @type {{ minute: number }} */ { minute }) => Math.abs(minute - middle);
  const [central] = hours.toSorted((a, b) => awayFrom(a) - awayFrom(b));
  const [worst] = hours.toSorted((a, b) => b.code - a.code);
  const { code, isDay } = isWet(worst) ? worst : central;
  return { temperature: central.temperature, code, isDay };
}

/**
 * The weather of a day in one symbol and one temperature, and what to be warned of.
 *
 * @param {{
 *   date: string, today: string, nowMinute: number, forecast: Forecast, way?: Way, place?: Position,
 * }} day `way` for a ride or loop whose route is known, `place` for a day of rest
 * @returns {{
 *   reach: ReturnType<typeof reachOf>, hour?: Pick<Hour, 'temperature' | 'code' | 'isDay'>,
 *   warnings: WeatherWarning[],
 * }} `hour` is missing where nothing is known; a trend and a day of rest warn of nothing,
 *   today of nothing that is over
 */
export function dayWeather({ date, today, nowMinute, forecast, way, place }) {
  const reach = reachOf({ date, today });
  if (reach === 'past') return { reach, warnings: [] };
  const moments = way ? momentsOf(way) : momentsAt(place);
  const hours = hoursOf({ forecast, date }, moments);
  if (hours.length === 0) return { reach, warnings: [] };
  const middle = (moments[0].minute + moments[moments.length - 1].minute) / 2;
  return {
    reach,
    hour: oneHour(hours, middle),
    warnings:
      way && reach === 'near'
        ? weatherWarnings({
            ...way,
            forecast,
            date,
            ...(date === today && { sinceMinute: nowMinute }),
          })
        : [],
  };
}
