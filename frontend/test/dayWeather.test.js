import { beforeEach, describe, expect, it } from 'vitest';
import { dangersIn, dayWeather, weatherWarnings } from '../src/lib/dayWeather.js';
import { daySchedule } from '../src/lib/daySchedule.js';
import { minuteAtKm } from '../src/lib/wayInTime.js';
import { forecastOf, RAIN, straightRoute } from './weather.setup.js';

const PLACES = [48, 48.25, 48.5].map((lat) => ({ lat, lon: 7 }));
const [SOUTH, , NORTH] = PLACES;
/** From 9:00 to about 10:29, with its highest point in the middle. */
let route;
let schedule;
let way;
beforeEach(() => {
  route = straightRoute(PLACES, {
    profile: [
      [0, 200],
      [37, 1200],
      [73.9, 300],
    ],
  });
  schedule = daySchedule({
    ...{ checkpoints: route.checkpoints, visits: [0], departMinute: 540, breakMinutes: 0 },
  });
  way = { route, schedule };
});
const date = '2027-06-04';
const dayWith = (weather, changes = {}) => ({
  ...{ date, today: '2027-06-01', nowMinute: 700, way },
  forecast: forecastOf({ places: PLACES, weather }),
  ...changes,
});
const warnings = (weather, changes) =>
  weatherWarnings({ ...way, date, forecast: forecastOf({ places: PLACES, weather }), ...changes });
const always = (values) => () => values;
const kinds = (found) => found.map(({ kind }) => kind);

describe('a warning', () => {
  it.each([
    ['49.9 km/h', { wind_gusts_10m: 49.9 }, []],
    ['50 km/h', { wind_gusts_10m: 50 }, [{ kind: 'gusty', gusts: 50 }]],
    ['69.9 km/h', { wind_gusts_10m: 69.9 }, [{ kind: 'gusty', gusts: 69.9 }]],
    ['70 km/h', { wind_gusts_10m: 70 }, [{ kind: 'storm', gusts: 70 }]],
    ['3.1°', { temperature_2m: 3.1 }, []],
    ['3°', { temperature_2m: 3 }, [{ kind: 'slippery', temperature: 3 }]],
    ['34.9°', { apparent_temperature: 34.9 }, []],
    ['35°', { apparent_temperature: 35 }, [{ kind: 'heat', temperature: 35 }]],
    ['1000 m', { visibility: 1000 }, []],
    ['999 m', { visibility: 999 }, [{ kind: 'fog', minute: 540 }]],
    ['code 86', { weather_code: 86 }, [{ kind: 'ice', minute: 540 }]],
    ['code 87', { weather_code: 87 }, []],
    ['code 94', { weather_code: 94 }, []],
    ['code 95', { weather_code: 95 }, [{ kind: 'thunderstorm', minute: 540 }]],
    ['code 99', { weather_code: 99 }, [{ kind: 'thunderstorm', minute: 540 }]],
  ])('at %s', (_name, values, expected) => {
    expect(warnings(always(values))).toEqual(expected);
  });

  it('is of ice for all that freezes or snows', () => {
    const codes = [45, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86];
    const icy = codes.filter(
      (code) => kinds(warnings(always({ weather_code: code })))[0] === 'ice',
    );

    expect(icy).toEqual([56, 57, 66, 67, 71, 73, 75, 77, 85, 86]);
  });

  it('has the time it begins, and the worst value', () => {
    const later = ({ hour }) =>
      hour > 10 ? { weather_code: 95, wind_gusts_10m: 80 } : { wind_gusts_10m: 72 };

    expect(warnings(later)).toEqual([
      { kind: 'storm', gusts: 80 },
      { kind: 'thunderstorm', minute: 600 },
    ]);
  });

  it('comes in the order of danger, without what another says already', () => {
    const all = { wind_gusts_10m: 90, weather_code: 96, visibility: 100 };
    expect(
      kinds(warnings(always({ ...all, temperature_2m: 1, apparent_temperature: 40 }))),
    ).toEqual(['storm', 'thunderstorm', 'slippery', 'fog', 'heat']);
    const cold = { weather_code: 75, temperature_2m: -4, visibility: 100, wind_gusts_10m: 55 };
    expect(kinds(warnings(always(cold)))).toEqual(['ice', 'fog', 'gusty']);
  });

  it('of a slippery road goes by the highest point, when the rider is there', () => {
    const coldInTheMiddle = ({ place }) =>
      place.lat === 48.25 ? { temperature_2m: 2 } : { temperature_2m: 9 };
    expect(warnings(coldInTheMiddle)).toEqual([{ kind: 'slippery', temperature: 2 }]);
    const coldAtTheEnds = ({ place }) =>
      place.lat === 48.25 ? { temperature_2m: 9 } : { temperature_2m: 2 };
    expect(warnings(coldAtTheEnds)).toEqual([]);
    const warmLater = ({ hour }) => ({ temperature_2m: hour < 10 ? 2 : 9 });
    expect(warnings(warmLater)).toEqual([]);
    expect(warnings(always({ temperature_2m: 1 }), { route: { ...route, profile: [] } })).toEqual(
      [],
    );
  });

  it('of frost has the time the road begins to freeze, unless ice or the pass says so', () => {
    const coldMorning =
      (degrees) =>
      ({ hour, place }) => ({
        temperature_2m: hour < 11 && place.lat !== 48.25 ? degrees : 9,
      });
    expect(warnings(coldMorning(0))).toEqual([{ kind: 'frost', minute: 540 }]);
    expect(warnings(coldMorning(0.1))).toEqual([]);
    expect(kinds(warnings(always({ temperature_2m: -2 })))).toEqual(['slippery']);
    const snowLater = ({ hour }) => ({
      ...coldMorning(-1)({ hour, place: PLACES[0] }),
      ...(hour > 10 && { weather_code: 71 }),
    });
    expect(kinds(warnings(snowLater))).toEqual(['ice']);
  });

  it('is not of what is over on the way', () => {
    // Thunder at 9 and again at 10; the pass is reached at about 9:44.
    const twice = ({ hour }) => (hour === 10 ? { weather_code: 95, wind_gusts_10m: 90 } : {});
    expect(warnings(twice, { sinceMinute: 599 })).toHaveLength(2);
    expect(warnings(twice, { sinceMinute: 600 })).toEqual([]);
    const thunder = always({ weather_code: 95 });
    expect(warnings(thunder, { sinceMinute: 580 })).toEqual([
      { kind: 'thunderstorm', minute: 570 },
    ]);
    const cold = always({ temperature_2m: 1 });
    const onThePass = minuteAtKm(schedule, 37);
    expect(warnings(cold, { sinceMinute: onThePass })).toHaveLength(1);
    expect(warnings(cold, { sinceMinute: onThePass + 1 })).toEqual([]);
  });

  it('is a danger, or a question of comfort', () => {
    const all = { wind_gusts_10m: 90, weather_code: 96, visibility: 100, temperature_2m: 1 };
    expect(dangersIn(warnings(always({ ...all, apparent_temperature: 40 })))).toBe(3);
    expect(dangersIn(warnings(always({ visibility: 100, wind_gusts_10m: 55 })))).toBe(0);
  });

  it('does not come of what nobody knows', () => {
    const missing = { wind_gusts_10m: null, apparent_temperature: null, visibility: null };
    expect(warnings(always(missing))).toEqual([]);
    expect(warnings(always({ temperature_2m: null }))).toEqual([]);
    expect(warnings(always({}), { schedule: { parts: [] } })).toEqual([]);
  });
});

describe('the weather of a day', () => {
  it('is that in the middle of the ride', () => {
    const { hour, reach } = dayWeather(
      dayWith(({ hour: at }) => ({ temperature_2m: at, weather_code: at === 10 ? 3 : 0 })),
    );
    expect(reach).toBe('near');
    // 9:45 is nearest to 10, in the hour that ends then.
    expect(hour).toEqual({ temperature: 10, code: 3, isDay: true });
  });

  it('shows what falls, even if it is only for a while', () => {
    const shower = ({ hour }) =>
      hour === 11 ? { ...RAIN, weather_code: 80 } : { weather_code: 2 };
    expect(dayWeather(dayWith(shower)).hour).toEqual({ temperature: 18, code: 80, isDay: true });
    const drizzle = ({ hour }) => ({ weather_code: hour === 11 ? 51 : 2 });
    expect(dayWeather(dayWith(drizzle)).hour.code).toBe(51);
  });

  it('does not show morning fog on a clear day', () => {
    const fog = ({ hour }) => ({ weather_code: hour < 10 || hour === 11 ? 48 : 1 });
    expect(dayWeather(dayWith(fog)).hour.code).toBe(1);
  });

  it('warns only of a day that is near', () => {
    const storm = always({ wind_gusts_10m: 90 });
    const on = (day) => dayWeather(dayWith(storm, { date: day }));

    expect(on('2027-06-08').warnings).toEqual([{ kind: 'storm', gusts: 90 }]);
    expect(on('2027-06-09')).toEqual({
      ...{ reach: 'trend', hour: { temperature: 18, code: 1, isDay: true }, warnings: [] },
    });
  });

  it('warns today only of what is still to come', () => {
    const storm = always({ wind_gusts_10m: 90 });
    const today = (nowMinute) => dayWeather(dayWith(storm, { today: date, nowMinute }));

    expect(today(560).warnings).toEqual([{ kind: 'storm', gusts: 90 }]);
    expect(today(700)).toMatchObject({ hour: { temperature: 18 }, warnings: [] });
  });

  it('is nothing for a day that is over or too far ahead', () => {
    const on = (day) => dayWeather(dayWith(always({}), { today: '2027-06-02', date: day }));

    expect(on('2027-06-01')).toEqual({ reach: 'past', warnings: [] });
    expect(on('2027-06-18')).toEqual({ reach: 'far', warnings: [] });
  });

  it('of a day of rest is that at the hotel in the afternoon, and warns of nothing', () => {
    const weather = ({ hour, place }) => ({
      ...{ temperature_2m: place.lat === NORTH.lat ? hour : -hour, wind_gusts_10m: 90 },
      weather_code: hour > 18 || hour <= 10 ? 95 : 0,
    });
    const rest = dayWeather(dayWith(weather, { way: undefined, place: NORTH }));

    expect(rest).toEqual({
      ...{ reach: 'near', hour: { temperature: 14, code: 95, isDay: true }, warnings: [] },
    });
    const evening = ({ hour }) => ({ weather_code: hour > 19 || hour <= 10 ? 95 : 0 });
    expect(dayWeather(dayWith(evening, { way: undefined, place: SOUTH })).hour.code).toBe(0);
  });

  it('is unknown without a place or a forecast', () => {
    const nothing = { reach: 'near', warnings: [] };
    expect(dayWeather(dayWith(always({}), { way: undefined }))).toEqual(nothing);
    expect(dayWeather(dayWith(always({}), { forecast: new Map() }))).toEqual(nothing);
  });

  it('on the date where the forecast ends is that of the hours it still has', () => {
    const untilTen = ({ date: day, hour }) =>
      day === '2027-06-16' && hour > 9 ? { temperature_2m: null } : { temperature_2m: 12 };
    const last = dayWeather(dayWith(untilTen, { date: '2027-06-16' }));

    expect(last).toMatchObject({ reach: 'trend', hour: { temperature: 12 } });
  });
});
