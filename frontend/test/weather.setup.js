// Weather a test makes up, as Open-Meteo would answer it, and days to ride through it.
import { daySchedules, hotelArrivals } from '../src/lib/dayTimes.js';
import { kilometresAlong } from '../src/lib/earthDistance.js';
import { addDays } from '../src/lib/localDates.js';
import { dayDates, readDays } from '../src/lib/tripDays.js';
import { placeKey, readForecast } from '../src/lib/weatherHours.js';
import { weatherPlaces } from '../src/lib/weatherPlaces.js';
import { TRIP_BODY } from './trips.js';

const HOUR_MS = 3_600_000;
const DRY_HOUR = {
  ...{ temperature_2m: 18, apparent_temperature: 18, precipitation: 0 },
  ...{ precipitation_probability: 0, weather_code: 1, wind_gusts_10m: 20 },
  ...{ visibility: 20_000, is_day: 1 },
};

const hoursFrom = new Map();
/** The 384 hours from a date on, made once: most tests share a few dates. */
function hoursOf(from) {
  if (!hoursFrom.has(from)) {
    hoursFrom.set(
      from,
      Array.from({ length: 384 }, (_, index) => {
        const time = new Date(Date.parse(`${from}T00:00Z`) + index * HOUR_MS)
          .toISOString()
          .slice(0, 16);
        const [date, clock] = time.split('T');
        const hour = Number(clock.slice(0, 2));
        // What an entry sums up belongs to the hour before it.
        return { time, ...(hour > 0 ? { date, hour } : { date: addDays(date, -1), hour: 24 }) };
      }),
    );
  }
  return hoursFrom.get(from);
}

/** Every hour of 16 days with the offset of the first one, as the service writes them. */
const answerFor = ({ place, from, weather, offsetHours, timezone }) => {
  const hours = hoursOf(from);
  const time = hours.map((one) => one.time);
  const entries = hours.map(({ date, hour }) => ({
    ...DRY_HOUR,
    ...weather({ date, hour, place }),
  }));
  const fields = Object.keys(DRY_HOUR).map((field) => [field, entries.map((one) => one[field])]);
  return {
    utc_offset_seconds: offsetHours * 3600,
    timezone,
    hourly: { time, ...Object.fromEntries(fields) },
  };
};

/** `weather({ date, hour, place })` says what is other than on a mild, dry day; `hour` 12 is the one from 11:00 to 12:00. */
export const forecastOf = ({
  places,
  from = '2027-06-01',
  weather = () => ({}),
  offsetHours = 2,
  timezone = 'Europe/Paris',
}) =>
  readForecast(
    places.map((place) => answerFor({ place, from, weather, offsetHours, timezone })),
    places.map(placeKey),
  );

export const RAIN = { precipitation: 1.2, precipitation_probability: 85, weather_code: 61 };
export const rainBetween =
  ({ from, to, dates }) =>
  ({ date, hour }) =>
    hour > from && hour <= to && (!dates || dates.includes(date)) ? RAIN : {};

const KM_PER_HOUR = 50;

/** A route straight from place to place, a third longer than the crow flies. */
export function straightRoute(places, changes = {}) {
  const outline = places.map(({ lat, lon }) => [lat, lon]);
  const along = kilometresAlong(outline).map((km) => km * 1.33);
  const seconds = (km) => Math.round((km / KM_PER_HOUR) * 3600);
  const distanceKm = along.at(-1);
  return {
    distanceKm,
    durationSeconds: seconds(distanceKm),
    checkpoints: along.map((km, pointIndex) => ({ pointIndex, km, seconds: seconds(km) })),
    profile: [],
    outline,
    ...changes,
  };
}

/** The trip as the page knows it; `routeOf` may change what `straightRoute` answers for a day. */
export function knownTrip(trip, { forecast, today = '2027-06-01', nowMinute = 480, routeOf } = {}) {
  const readings = new Map(readDays(trip).map((reading) => [reading.day.id, reading]));
  const routes = new Map(
    [...readings.values()].flatMap(({ day, from, to, kind }) => {
      if (kind !== 'ride' && kind !== 'loop') return [];
      const route = straightRoute([from, ...day.stops, to]);
      return [[day.id, { routeId: day.id, route: routeOf ? routeOf(route, day) : route }]];
    }),
  );
  const schedules = daySchedules(trip, routes);
  const arrivals = hotelArrivals(trip, schedules);
  const dates = dayDates(trip);
  return {
    ...{ trip, readings, routes, schedules, arrivals, dates },
    ...{ forecast: forecast ?? new Map(), today, nowMinute },
  };
}

/** The trip in the weather of a test, asked for where the page would. */
export function known(weather, { trip = TRIP_BODY, from = '2027-06-01', ...changes } = {}) {
  const dry = knownTrip(trip, { today: from, ...changes });
  return { ...dry, forecast: forecastOf({ places: weatherPlaces(dry), from, weather }) };
}

/** With no hotel that is booked. */
export const unbooked = (trip = TRIP_BODY) => ({
  ...trip,
  stays: trip.stays.map((stay) => ({ ...stay, status: 'idea' })),
});
