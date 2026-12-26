// @ts-check

import { formatClock, formatDay, formatDistance } from './format.js';

/** @typedef {Record<string, string | number>} Values */
/** @typedef {{ fromMinute: number, toMinute: number }} Span */
/**
 * What rules answer of the weather, raw; which of them there are depends on what is said.
 *
 * @typedef {{
 *   spells?: Span[], minute?: number, date?: string, gusts?: number, temperature?: number,
 *   distanceKm?: number, count?: number,
 * }} WeatherValues
 */
/** @typedef {{ kind: 'storm' | 'gusty', gusts: number } | { kind: 'thunderstorm' | 'ice' | 'frost' | 'fog', minute: number } | { kind: 'slippery' | 'heat', temperature: number }} WeatherWarning */

/** By the WMO code from which on it is so, https://open-meteo.com/en/docs#weather_variable_documentation. @type {[number, string, string][]} code, sentence, symbol in icons.svg */
const SKIES = [
  [0, 'clear', 'sky-clear'],
  [1, 'mostlyClear', 'sky-clear'],
  [2, 'partlyCloudy', 'sky-partly'],
  [3, 'overcast', 'sky-overcast'],
  [45, 'fog', 'sky-fog'],
  [51, 'drizzle', 'sky-rain'],
  [56, 'freezingRain', 'sky-snow'],
  [61, 'rain', 'sky-rain'],
  [65, 'heavyRain', 'sky-rain'],
  [66, 'freezingRain', 'sky-snow'],
  [71, 'snow', 'sky-snow'],
  [80, 'showers', 'sky-rain'],
  [85, 'snowShowers', 'sky-snow'],
  [95, 'thunderstorm', 'sky-thunder'],
  [96, 'hail', 'sky-thunder'],
];

/** So that no line ends between the number and its unit. @param {string} text */
const inOneLine = (text) => text.replace(' ', '\u00a0');

/** @type {Record<string, string>} what a clear sky shows after sunset */
const AT_NIGHT = { 'sky-clear': 'sky-clear-night' };

/**
 * Turns what the rules answer of weather, rain and closed roads into sentences.
 *
 * @param {{ translate: (key: string, values?: Values) => string, locale: string }} language
 */
export function createWeatherWords({ translate, locale }) {
  /** @param {string} unit @param {number} value */
  const inWhole = (unit, value) =>
    new Intl.NumberFormat(locale, {
      style: 'unit',
      unit,
      maximumFractionDigits: 0,
      signDisplay: 'negative',
    }).format(value);
  const temperature = (/** @type {number} */ degrees) => inWhole('celsius', degrees);
  const span = (/** @type {Span} */ { fromMinute, toMinute }) =>
    translate('weather.span', { from: formatClock(fromMinute), to: formatClock(toMinute) });

  /** For the placeholders of any sentence about weather. @param {WeatherValues} raw @returns {Values} */
  const values = ({ spells, minute, date, gusts, temperature: degrees, distanceKm, count }) => ({
    ...(spells && { times: new Intl.ListFormat(locale).format(spells.map(span)) }),
    ...(minute !== undefined && { time: formatClock(minute) }),
    ...(date && { date: formatDay(date, locale) }),
    ...(gusts !== undefined && { speed: inWhole('kilometer-per-hour', gusts) }),
    ...(degrees !== undefined && { temperature: temperature(degrees) }),
    ...(distanceKm !== undefined && { distance: inOneLine(formatDistance(distanceKm, locale)) }),
    ...(count !== undefined && { count }),
  });

  return {
    values,
    temperature,

    /** The symbol of icons.svg and what it means. @param {{ code: number, isDay: boolean }} hour */
    sky({ code, isDay }) {
      const [, name, icon] = /** @type {[number, string, string]} */ (
        SKIES.findLast(([from]) => code >= from)
      );
      return {
        text: translate(`weather.sky.${name}`),
        icon: isDay ? icon : (AT_NIGHT[icon] ?? icon),
      };
    },

    /** @param {WeatherWarning} warning */
    warning: ({ kind, ...raw }) => translate(`weather.warn.${kind}`, values(raw)),

    /** @param {Span[]} spells at least one */
    rainOnWay: (spells) => translate('weather.rainOnWay', values({ spells })),

    /** What another departure is good for. @param {{ departMinute: number, wetMinutes: number }} better */
    departure: ({ departMinute, wetMinutes }) =>
      translate(
        wetMinutes === 0 ? 'weather.leaveDry' : 'weather.leaveLessRain',
        values({ minute: departMinute }),
      ),

    /** A road that is closed at the time of the day; without `detourKm` there is no way round it. @param {{ detourKm?: number }} closure */
    closure: ({ detourKm }) =>
      detourKm === undefined
        ? translate('closure.noWay')
        : translate('closure.closed', values({ distanceKm: detourKm })),

    /** What the picture of the rain map shows where the rider is. @param {{ rain: boolean | 'unknown', place?: string }} here `place` a name nearby */
    rainHere({ rain, place }) {
      if (rain === 'unknown') return translate('rain.unknownHere');
      if (!rain) return translate('rain.dryHere');
      return place ? translate('rain.rainNear', { place }) : translate('rain.rainHere');
    },
  };
}
