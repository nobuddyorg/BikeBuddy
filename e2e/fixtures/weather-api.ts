// Open-Meteo as the browser meets it, with the weather a spec wants. No Playwright here:
// functions/test/unit/e2eWeatherMockContract.test.js holds it to what the real service answered.
import type { Position } from './trip-api';

/** The hourly fields the app asks for, and nothing else. */
const FIELDS = [
  'temperature_2m',
  'apparent_temperature',
  'precipitation',
  'precipitation_probability',
  'weather_code',
  'wind_gusts_10m',
  'visibility',
  'is_day',
] as const;
const PARAMETERS = ['latitude', 'longitude', 'timezone', 'forecast_days', 'hourly'];
const UNITS = ['°C', '°C', 'mm', '%', 'wmo code', 'km/h', 'm', ''];

const DAYS = 16;
const HOURS_PER_DAY = 24;
const HOUR_MS = 3_600_000;
/** The service knows no more of the last hours, and less of the chance of rain. */
const LAST_HOURS_UNKNOWN = 4;
const LAST_CHANCES_UNKNOWN = 34;
/** Summer time in Paris, where every trip of the mocks is ridden. */
const UTC_OFFSET_HOURS = 2;

type Field = (typeof FIELDS)[number];
type Values = Record<Field, number | null>;

/** An hour at a place; `hour` 12 is the one from 11:00 to 12:00, by the clock there. */
export interface Moment {
  date: string;
  hour: number;
  place: Position;
}

/** What is other than on a dry, mild day. */
export type Weather = (moment: Moment) => Partial<Values>;

const RAIN = { precipitation: 1.2, precipitation_probability: 85, weather_code: 61 };

export const DRY: Weather = () => ({});

/** From one full hour to another, on every day or on one. */
export const rainBetween =
  ({ from, to, date }: { from: number; to: number; date?: string }): Weather =>
  (moment) =>
    moment.hour > from && moment.hour <= to && (!date || moment.date === date) ? RAIN : {};

/** Gusts of 78 km/h all afternoon, and thunderstorms from 15:00 to 17:00. */
export const STORM: Weather = ({ hour }) => ({
  ...(hour > 12 && hour <= 20 && { wind_gusts_10m: 78 }),
  ...(hour > 15 && hour <= 17 && { ...RAIN, weather_code: 95 }),
});

/** Around freezing the whole day, with snow in the morning. */
export const FROST: Weather = ({ hour }) => ({
  temperature_2m: hour < 11 ? -1 : 2,
  apparent_temperature: -4,
  ...(hour > 8 && hour <= 10 && { ...RAIN, weather_code: 73 }),
});

/** Nothing at all from this date on, as at the end of the 16 days in the north. */
export const missingFrom =
  (date: string): Weather =>
  (moment) =>
    moment.date < date ? {} : Object.fromEntries(FIELDS.map((field) => [field, null]));

/** A dry day: 10° at dawn, 24° in the afternoon. */
function mild({ hour }: Moment): Values {
  const warmth = Math.max(0, Math.sin(((hour - 5) / 20) * Math.PI));
  const temperature = Number((10 + 14 * warmth).toFixed(1));
  return {
    temperature_2m: temperature,
    apparent_temperature: temperature - 1,
    precipitation: 0,
    precipitation_probability: 5,
    weather_code: 1,
    wind_gusts_10m: 18,
    visibility: 24_000,
    is_day: hour >= 6 && hour < 22 ? 1 : 0,
  };
}

/** The hour that ends then: midnight is the last one of the day before. */
export function momentAt(utcMs: number, place: Position): Moment {
  const [date, clock] = new Date(utcMs + UTC_OFFSET_HOURS * HOUR_MS).toISOString().split('T');
  const hour = Number(clock.slice(0, 2));
  if (hour > 0) return { date, hour, place };
  const dayBefore = new Date(Date.parse(date) - 1).toISOString().slice(0, 10);
  return { date: dayBefore, hour: HOURS_PER_DAY, place };
}

function answerFor(place: Position, { today, weather }: { today: string; weather: Weather }) {
  const count = DAYS * HOURS_PER_DAY;
  const firstMs = Date.parse(today) - UTC_OFFSET_HOURS * HOUR_MS;
  const entries = Array.from({ length: count }, (_, index): Values => {
    const moment = momentAt(firstMs + index * HOUR_MS, place);
    const values = { ...mild(moment), ...weather(moment) };
    if (index >= count - LAST_CHANCES_UNKNOWN) values.precipitation_probability = null;
    if (index < count - LAST_HOURS_UNKNOWN) return values;
    const { is_day } = values;
    return { ...(Object.fromEntries(FIELDS.map((field) => [field, null])) as Values), is_day };
  });
  const time = entries.map((_, index) =>
    new Date(Date.parse(today) + index * HOUR_MS).toISOString().slice(0, 16),
  );
  return {
    // That of the service's grid, never exactly what was asked.
    latitude: place.lat + 0.004,
    longitude: place.lon - 0.004,
    generationtime_ms: 0.34,
    utc_offset_seconds: UTC_OFFSET_HOURS * 3600,
    timezone: 'Europe/Paris',
    timezone_abbreviation: 'GMT+2',
    elevation: 196,
    hourly_units: {
      time: 'iso8601',
      ...Object.fromEntries(FIELDS.map((field, index) => [field, UNITS[index]])),
    },
    hourly: {
      time,
      ...Object.fromEntries(FIELDS.map((field) => [field, entries.map((entry) => entry[field])])),
    },
  };
}

const refusal = (status: number, reason: string) => ({ status, body: { error: true, reason } });

/** What the app may not send: more than it needs, or a place more exact than about a kilometre. */
function objection(query: URLSearchParams) {
  const unexpected = [...query.keys()].filter((name) => !PARAMETERS.includes(name));
  if (unexpected.length > 0) return `The app sends too much: ${unexpected.join(', ')}`;
  if (query.get('timezone') !== 'auto') return 'timezone must be auto';
  if (query.get('forecast_days') !== String(DAYS)) return `forecast_days must be ${DAYS}`;
  if (query.get('hourly') !== FIELDS.join(',')) return `hourly must be ${FIELDS.join(',')}`;
  const positions = `${query.get('latitude')},${query.get('longitude')}`.split(',');
  const isRounded = positions.every((degrees) => /^-?\d{1,3}(\.\d{1,2})?$/.test(degrees));
  return isRounded ? '' : `Places must be rounded to two decimals: ${positions.join(' ')}`;
}

function placesOf(query: URLSearchParams): Position[] {
  const [latitudes, longitudes] = ['latitude', 'longitude'].map((name) =>
    (query.get(name) ?? '').split(',').map(Number),
  );
  return latitudes.map((lat, index) => ({ lat, lon: longitudes[index] }));
}

/** `today` is the first day of the forecast, that of the frozen clock. */
export function createForecastApi({ today }: { today: string }) {
  let weather = DRY;
  let outage = 0;
  const asked: Position[][] = [];
  return {
    show: (wanted: Weather) => void (weather = wanted),
    /** Refuses with this status, 429 for too many requests, until `repair`. */
    breakDown: (status: number) => void (outage = status),
    repair: () => void (outage = 0),
    /** The places of each request that came through, in turn. */
    asked: () => asked,
    answer(url: string) {
      const query = new URL(url).searchParams;
      const wrong = objection(query);
      if (wrong) return refusal(400, wrong);
      const places = placesOf(query);
      asked.push(places);
      if (outage) return refusal(outage, 'Minutely API request limit exceeded.');
      const answers = places.map((place, index) => ({
        ...answerFor(place, { today, weather }),
        ...(index > 0 && { location_id: index }),
      }));
      return { status: 200, body: answers.length === 1 ? answers[0] : answers };
    },
  };
}
