// @ts-check

import { readForecast } from './weatherHours.js';

const ADDRESS = 'https://api.open-meteo.com/v1/forecast';
const FIELDS = [
  'temperature_2m',
  'apparent_temperature',
  'precipitation',
  'precipitation_probability',
  'weather_code',
  'wind_gusts_10m',
  'visibility',
  'is_day',
];
/** Today and the 15 days after it: all the service has, so that a trip that moves asks for nothing. */
const FORECAST_DAYS = 16;

/** Where to ask for the weather of these places, and nothing about who asks. @param {string[]} keys by `placeKey` */
export function forecastAddress(keys) {
  const positions = keys.map((key) => key.split(','));
  return `${ADDRESS}?${[
    `latitude=${positions.map(([lat]) => lat)}`,
    `longitude=${positions.map(([, lon]) => lon)}`,
    'timezone=auto',
    `forecast_days=${FORECAST_DAYS}`,
    `hourly=${FIELDS}`,
  ].join('&')}`;
}

/** Whether a field can be drawn: a number or, where nobody knows, `null`. @param {any} hourly @param {string} field */
const isReadable = (hourly, field) =>
  Array.isArray(hourly[field]) &&
  hourly[field].every(
    (value) =>
      value === null || (Number.isFinite(value) && (field !== 'weather_code' || value >= 0)),
  );

/**
 * The forecast, or an error where the service has changed what it answers: better no weather than a trip
 * that cannot be drawn.
 *
 * @param {any} answer @param {string[]} keys as they were asked for
 */
export function readAnswer(answer, keys) {
  for (const { hourly } of [answer].flat()) {
    const missing = FIELDS.filter((field) => !isReadable(hourly, field));
    if (missing.length > 0) throw new Error(`The forecast has no ${missing.join(', ')}`);
  }
  return readForecast(answer, keys);
}
