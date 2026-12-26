import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import {
  hoursAt,
  isWet,
  placeKey,
  rainFromHours,
  readForecast,
  utcOffsetAt,
} from '../src/lib/weatherHours.js';

/** What the service answered on 26 December 2026 (testing.md, "Weather"). */
const answered = (name) =>
  JSON.parse(readFileSync(new URL(`weatherAnswers/${name}.json`, import.meta.url), 'utf8'));

const COLMAR = { lat: 48.0794, lon: 7.3585 };
const KEY = '48.08,7.36';
const UNKNOWN = { unknown: true };

/** Two days, each value the number of its entry unless a test says otherwise. */
const numbered = (fields = {}) => {
  const entries = Array.from({ length: 48 }, (_, index) => index);
  const time = entries.map(
    (index) => `2027-06-0${index < 24 ? 4 : 5}T${String(index % 24).padStart(2, '0')}:00`,
  );
  return {
    utc_offset_seconds: 7200,
    hourly: {
      time,
      ...{ temperature_2m: entries, apparent_temperature: entries, precipitation: entries },
      ...{ precipitation_probability: entries, weather_code: entries, wind_gusts_10m: entries },
      ...{ visibility: entries, is_day: entries.map(() => 1), ...fields },
    },
  };
};
const at = (minute, { fields, date = '2027-06-04', place = COLMAR } = {}) =>
  hoursAt({ forecast: readForecast(numbered(fields), [KEY]), place, date, minute });

describe('a place that is asked for', () => {
  it('is only as exact as about a kilometre', () => {
    expect(placeKey(COLMAR)).toBe(KEY);
    expect(placeKey({ lat: 48, lon: -7.1 })).toBe('48,-7.1');
    expect(placeKey({ lat: -0.001, lon: 0.004 })).toBe('0,0');
  });
});

describe('two places that are equally near', () => {
  it('give the hour of the one that was asked for first', () => {
    const [warm, cold] = [30, 1].map((degrees) =>
      numbered({ temperature_2m: Array.from({ length: 48 }, () => degrees) }),
    );
    const forecast = readForecast([warm, cold], ['0.1,0', '-0.1,0']);
    const place = { lat: 0, lon: 0 };

    expect(hoursAt({ forecast, place, date: '2027-06-04', minute: 600 }).temperature).toBe(30);
  });
});

describe('the real answer', () => {
  it('for one place is read', () => {
    const forecast = readForecast(answered('one-place'), [KEY]);
    const near = { forecast, place: COLMAR };

    expect(hoursAt({ ...near, date: '2026-12-27', minute: 740 })).toEqual({
      ...{ temperature: 7.6, feelsLike: 5, visibility: 5520, isDay: true },
      ...{ rainMm: 0.8, rainChance: 40, gusts: 18.7, code: 61 },
    });
    expect(utcOffsetAt({ ...near, date: '2026-12-27' })).toBe(60);
  });

  it('has no chance of rain on its last day, and nothing at its end', () => {
    const forecast = readForecast(answered('one-place'), [KEY]);
    const lastDay = (minute) => hoursAt({ forecast, place: COLMAR, date: '2027-01-10', minute });

    expect(lastDay(600)).toMatchObject({ temperature: expect.any(Number) });
    expect(lastDay(600)).not.toHaveProperty('rainChance');
    expect(lastDay(1230)).toEqual(UNKNOWN);
  });

  it('for several places goes by the order they were asked in', () => {
    const answer = answered('two-places');
    const forecast = readForecast(answer, [KEY, '47.9,7.1']);
    const temperatureAt = (place) =>
      hoursAt({ forecast, place, date: '2026-12-26', minute: 720 }).temperature;

    expect(temperatureAt(COLMAR)).toBe(answer[0].hourly.temperature_2m[12]);
    expect(temperatureAt({ lat: 47.901, lon: 7.098 })).toBe(answer[1].hourly.temperature_2m[12]);
    expect(answer[0].hourly.temperature_2m[12]).not.toBe(answer[1].hourly.temperature_2m[12]);
  });
});

describe('the weather at a minute', () => {
  it('has the sums of the hour it lies in and the rest of the nearest', () => {
    const during = { rainMm: 12, rainChance: 12, code: 61, gusts: 12 };
    const around = (hour) => ({ temperature: hour, feelsLike: hour, visibility: hour });

    expect(at(11 * 60)).toEqual({ ...during, ...around(11), isDay: true });
    expect(at(11 * 60 + 29)).toEqual({ ...during, ...around(11), isDay: true });
    expect(at(11 * 60 + 30)).toEqual({ ...during, ...around(12), isDay: true });
    expect(at(11 * 60 + 59)).toEqual({ ...during, ...around(12), isDay: true });
  });

  it('goes on past midnight', () => {
    expect(at(23 * 60)).toMatchObject({ temperature: 23, rainMm: 24 });
    expect(at(24 * 60 + 10)).toMatchObject({ temperature: 24, rainMm: 25 });
    expect(at(10, { date: '2027-06-05' })).toEqual(at(24 * 60 + 10));
  });

  it('is unknown before and after the forecast', () => {
    expect(at(600, { date: '2027-06-03' })).toEqual(UNKNOWN);
    expect(at(23 * 60, { date: '2027-06-03' })).toEqual(UNKNOWN);
    expect(at(600, { date: '2027-06-06' })).toEqual(UNKNOWN);
    // The sum of the last hour would stand on the next day.
    expect(at(23 * 60, { date: '2027-06-05' })).toEqual(UNKNOWN);
  });

  it('is that of the nearest place, but not of one far away', () => {
    const cold = numbered({ temperature_2m: numbered().hourly.is_day.map(() => -5) });
    const forecast = readForecast([numbered(), cold], [KEY, '48.2,7.36']);
    const temperatureAt = (lat) =>
      hoursAt({ forecast, place: { lat, lon: 7.36 }, date: '2027-06-04', minute: 600 }).temperature;

    expect(temperatureAt(48.1)).toBe(10);
    expect(temperatureAt(48.18)).toBe(-5);
    expect(at(600, { place: { lat: 48.34, lon: 7.36 } })).toMatchObject({ temperature: 10 });
    expect(at(600, { place: { lat: 48.36, lon: 7.36 } })).toEqual(UNKNOWN);
    expect(at(600, { place: { lat: 48.36, lon: 7.36 } })).not.toHaveProperty('temperature');
    expect(
      utcOffsetAt({ forecast, place: { lat: 40, lon: 7 }, date: '2027-06-04' }),
    ).toBeUndefined();
  });

  const none = numbered().hourly.time.map(() => null);

  it.each(['temperature_2m', 'precipitation', 'weather_code'])('is unknown without %s', (field) => {
    expect(at(600, { fields: { [field]: none } })).toEqual(UNKNOWN);
  });

  it('leaves out what else is missing, but not a zero', () => {
    const fields = { precipitation_probability: none, visibility: none, is_day: none };
    const zeros = none.map(() => 0);

    expect(at(600, { fields: { ...fields, wind_gusts_10m: zeros, precipitation: zeros } })).toEqual(
      { ...{ temperature: 10, feelsLike: 10, rainMm: 0, code: 11, gusts: 0 }, isDay: false },
    );
  });
});

describe('rain', () => {
  const hourOf = ({ mm = 0, chance = 0, code = 3 }) => {
    const all = (value) => numbered().hourly.time.map(() => value);
    const fields = { precipitation: all(mm), precipitation_probability: all(chance) };
    return at(600, { fields: { ...fields, weather_code: all(code) } });
  };

  it('is what falls or is as likely as not, and looks like it', () => {
    expect(hourOf({ mm: 0.2 }).code).toBe(61);
    expect(hourOf({ mm: 0.1 }).code).toBe(3);
    expect(hourOf({ chance: 50 }).code).toBe(61);
    expect(hourOf({ chance: 49 }).code).toBe(3);
    expect(hourOf({ chance: null }).code).toBe(3);
  });

  it('keeps the look of what falls', () => {
    expect(hourOf({ mm: 1, code: 51 }).code).toBe(51);
    expect(hourOf({ mm: 1, code: 50 }).code).toBe(61);
    expect(hourOf({ mm: 1, code: 95 }).code).toBe(95);
  });

  it('is there from drizzle on, so that nothing looks dry beside its symbol', () => {
    expect(isWet(hourOf({ code: 51 }))).toBe(true);
    expect(isWet(hourOf({ code: 50 }))).toBe(false);
    expect(isWet(hourOf({ chance: 50 }))).toBe(true);
  });

  it('is known by place and minute', () => {
    const dry = numbered().hourly.time.map(() => 0);
    const fields = {
      ...{ precipitation: dry.with(12, 1), precipitation_probability: dry, weather_code: dry },
    };
    const forecast = readForecast(numbered(fields), [KEY]);
    const rainAt = rainFromHours({ forecast, date: '2027-06-04' });

    expect([659, 660, 719, 720].map((minute) => rainAt(COLMAR, minute))).toEqual([
      ...[false, true, true, false],
    ]);
    expect(rainAt({ lat: 40, lon: 7 }, 660)).toBe('unknown');
    expect(rainAt(COLMAR, 5000)).toBe('unknown');
  });

  it('is the same however the day is written', () => {
    const forecast = readForecast(answered('one-place'), [KEY]);
    const [rainOnFirst, rainOnNext] = ['2026-12-26', '2026-12-27'].map((date) =>
      rainFromHours({ forecast, date }),
    );

    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1439 }), (minute) => {
        expect(rainOnNext(COLMAR, minute)).toBe(rainOnFirst(COLMAR, minute + 1440));
      }),
    );
  });
});
