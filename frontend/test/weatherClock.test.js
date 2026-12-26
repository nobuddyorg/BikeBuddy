// The service writes every hour with the offset of today. Behind a change to or from summer time that is
// not what the clock on the wall shows, and a rider goes by that one.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { hoursAt, readForecast, utcOffsetAt } from '../src/lib/weatherHours.js';

const PLACE = { lat: 48, lon: 7 };
const KEY = '48,7';
const HOUR_MS = 3_600_000;
const COUNT = 384;

/** Each hour holds its number, so a test sees which one was read. */
function numbered({ from, offsetHours, timezone }) {
  const numbers = Array.from({ length: COUNT }, (_, index) => index);
  const time = numbers.map((index) =>
    new Date(Date.parse(`${from}T00:00Z`) + index * HOUR_MS).toISOString().slice(0, 16),
  );
  const hourly = { time };
  for (const field of [
    ...['temperature_2m', 'apparent_temperature', 'precipitation', 'precipitation_probability'],
    ...['weather_code', 'wind_gusts_10m', 'visibility', 'is_day'],
  ])
    hourly[field] = numbers;
  return readForecast({ utc_offset_seconds: offsetHours * 3600, timezone, hourly }, [KEY]);
}
let spring;
let autumn;
beforeEach(() => {
  spring = numbered({ from: '2027-03-20', offsetHours: 1, timezone: 'Europe/Paris' });
  autumn = numbered({ from: '2027-10-25', offsetHours: 2, timezone: 'Europe/Paris' });
});
const at = (forecast, date, minute) => hoursAt({ forecast, place: PLACE, date, minute });

/** Hours from the first entry to a moment written with its offset. */
const hoursSince = (forecast, moment) => {
  const [{ hourly, utcOffsetMinutes }] = forecast.values();
  return (Date.parse(moment) - Date.parse(`${hourly.time[0]}Z`)) / HOUR_MS + utcOffsetMinutes / 60;
};

describe('the change to summer time', () => {
  it('leaves the days before it as they are', () => {
    expect(at(spring, '2027-03-27', 720).temperature).toBe(
      hoursSince(spring, '2027-03-27T12:00+01:00'),
    );
  });

  it('moves the days behind it by an hour', () => {
    const noon = at(spring, '2027-03-28', 720);

    expect(noon.temperature).toBe(hoursSince(spring, '2027-03-28T12:00+02:00'));
    expect(noon.rainMm).toBe(noon.temperature + 1);
    expect(at(spring, '2027-04-02', 480).temperature).toBe(
      hoursSince(spring, '2027-04-02T08:00+02:00'),
    );
  });

  it('has an hour that nobody lives through, and none that is unknown', () => {
    const night = [60, 90, 120, 150, 180].map((minute) => at(spring, '2027-03-28', minute).rainMm);
    const first = hoursSince(spring, '2027-03-28T01:00+01:00');

    expect(night).toEqual([first + 1, first + 1, first + 1, first + 1, first + 2]);
  });

  it('is passed by a ride through the night before', () => {
    const evening = at(spring, '2027-03-27', 23 * 60).temperature;

    expect(at(spring, '2027-03-27', 27 * 60).temperature).toBe(evening + 3);
    expect(at(spring, '2027-03-27', 28 * 60)).toEqual(at(spring, '2027-03-28', 4 * 60));
  });
});

describe('the change to winter time', () => {
  it('moves the days behind it by an hour the other way', () => {
    expect(at(autumn, '2027-10-30', 720).temperature).toBe(
      hoursSince(autumn, '2027-10-30T12:00+02:00'),
    );
    expect(at(autumn, '2027-10-31', 720).temperature).toBe(
      hoursSince(autumn, '2027-10-31T12:00+01:00'),
    );
  });

  it('takes the first of the hour that comes twice', () => {
    expect(at(autumn, '2027-10-31', 120).temperature).toBe(
      hoursSince(autumn, '2027-10-31T02:00+02:00'),
    );
    expect(at(autumn, '2027-10-31', 180).temperature).toBe(
      hoursSince(autumn, '2027-10-31T03:00+01:00'),
    );
  });

  it('is unknown one hour sooner at the end of the forecast', () => {
    expect(at(autumn, '2027-11-09', 21 * 60)).toMatchObject({ rainMm: COUNT - 1 });
    expect(at(autumn, '2027-11-09', 22 * 60)).toEqual({ unknown: true });
  });
});

describe('the day of the change itself', () => {
  it('is right although its first hours have another offset than the answer', () => {
    const forecast = numbered({ from: '2027-03-28', offsetHours: 2, timezone: 'Europe/Paris' });

    expect(at(forecast, '2027-03-28', 720).temperature).toBe(12);
    expect(at(forecast, '2027-03-28', 60).temperature).toBe(
      hoursSince(forecast, '2027-03-28T01:00+01:00'),
    );
  });
});

describe('the offset from UTC', () => {
  const on = (forecast, date, minute) => utcOffsetAt({ forecast, place: PLACE, date, minute });

  it('is that of the date, not of today', () => {
    expect(on(spring, '2027-03-27')).toBe(60);
    expect(on(spring, '2027-03-28')).toBe(120);
    expect(on(autumn, '2027-10-30')).toBe(120);
    expect(on(autumn, '2027-10-31')).toBe(60);
  });

  it('is exact to the hour around the change', () => {
    expect([0, 119, 180, 240].map((minute) => on(spring, '2027-03-28', minute))).toEqual([
      ...[60, 60, 120, 120],
    ]);
    expect([0, 119, 180, 240].map((minute) => on(autumn, '2027-10-31', minute))).toEqual([
      ...[120, 120, 60, 60],
    ]);
    // The first of the hour that comes twice.
    expect(on(autumn, '2027-10-31', 150)).toBe(120);
    expect(on(spring, '2027-03-27', 24 * 60 + 200)).toBe(120);
  });

  it.each([
    ['America/St_Johns', -3.5, '2027-01-05', -210],
    ['Asia/Kolkata', 5.5, '2027-01-05', 330],
    ['Atlantic/Azores', -1, '2027-01-05', -60],
    // The hour on the other side of the world, where summer ends in April.
    ['Australia/Sydney', 11, '2027-04-05', 600],
  ])('is known in %s', (timezone, offsetHours, date, offset) => {
    const from = `${date.slice(0, 8)}01`;

    expect(on(numbered({ from, offsetHours, timezone }), date)).toBe(offset);
  });

  it.each([undefined, 'Europe/Atlantis'])('is that of the answer in the zone %s', (timezone) => {
    const forecast = numbered({ from: '2027-03-20', offsetHours: 1, timezone });

    expect(on(forecast, '2027-04-01')).toBe(60);
    expect(at(forecast, '2027-04-01', 720).temperature).toBe(12 * 24 + 12);
  });
});

describe('reading an answer', () => {
  /** How often the calendar of the browser is asked, which takes long. */
  function countOf(read) {
    const { DateTimeFormat } = Intl;
    let count = 0;
    const spy = vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function (...options) {
      const format = new DateTimeFormat(...options);
      return {
        format(ms) {
          count += 1;
          return format.format(ms);
        },
      };
    });
    read();
    spy.mockRestore();
    return count;
  }

  it('takes the hours as they are where the clock does not change', () => {
    const read = (from) => () => numbered({ from, offsetHours: 1, timezone: 'Europe/Paris' });

    expect(countOf(read('2027-01-10'))).toBe(2);
    expect(countOf(read('2027-03-20'))).toBeGreaterThan(COUNT);
  });
});

describe('any hour of the forecast', () => {
  const ZONES = [
    ...['Europe/Paris', 'Europe/London', 'Europe/Athens', 'America/New_York'],
    ...['America/Los_Angeles', 'Australia/Sydney', 'America/Santiago', 'Asia/Tokyo', 'UTC'],
  ];

  /** The clock on the wall and the offset, from the browser's own calendar. */
  function wallClock(ms, timeZone) {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-GB', {
        ...{ timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit' },
        ...{ hour: '2-digit', minute: '2-digit' },
      })
        .formatToParts(ms)
        .map(({ type, value }) => [type, value]),
    );
    const date = `${parts.year}-${parts.month}-${parts.day}`;
    const minute = Number(parts.hour) * 60 + Number(parts.minute);
    return { date, minute, offset: (Date.parse(date) + minute * 60_000 - ms) / 60_000 };
  }

  it('is found by the clock on the wall, all year and everywhere', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...ZONES),
        fc.integer({ min: 0, max: 364 }),
        fc.integer({ min: 1, max: COUNT - 3 }),
        (timezone, day, hour) => {
          const dayMs = Date.UTC(2027, 0, 1 + day);
          const offsetHours = wallClock(dayMs + 12 * HOUR_MS, timezone).offset / 60;
          const from = new Date(dayMs).toISOString().slice(0, 10);
          const forecast = numbered({ from, offsetHours, timezone });
          const ms = dayMs + (hour - offsetHours) * HOUR_MS;
          const { date, minute, offset } = wallClock(ms, timezone);
          // The second time of an hour that comes twice cannot be told from the first.
          const isRepeated = wallClock(ms - HOUR_MS, timezone).minute === minute;
          fc.pre(!isRepeated);

          expect(at(forecast, date, minute).temperature).toBe(hour);
          const isBesideChange = [-1, 1].some(
            (hours) => wallClock(ms + hours * HOUR_MS, timezone).offset !== offset,
          );
          if (!isBesideChange) {
            expect(utcOffsetAt({ forecast, place: PLACE, date, minute })).toBe(offset);
          }
        },
      ),
    );
  });
});
