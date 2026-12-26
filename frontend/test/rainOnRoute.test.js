import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { bestDeparture } from '../src/lib/bestDeparture.js';
import { daySchedule } from '../src/lib/daySchedule.js';
import {
  forecastsDisagree,
  rainByTheHour,
  rainInEither,
  rainOnRoute,
  wetMinutes,
} from '../src/lib/rainOnRoute.js';
import { rainFromHours } from '../src/lib/weatherHours.js';
import { forecastOf, rainBetween } from './weather.setup.js';

const SOUTH = { lat: 48, lon: 7 };
/** 250 km due north in five hours. */
const route = {
  distanceKm: 250,
  durationSeconds: 5 * 3600,
  outline: [
    [48, 7],
    [50, 7],
  ],
};
const scheduleFor = (departMinute, hours = 5) =>
  daySchedule({
    checkpoints: [
      { pointIndex: 0, km: 0, seconds: 0 },
      { pointIndex: 1, km: 250, seconds: hours * 3600 },
    ],
    visits: [],
    departMinute,
    breakMinutes: 0,
  });
const NINE = 540;
const rainWhile =
  (...spans) =>
  (_place, minute) =>
    spans.some(([from, to]) => minute >= from && minute < to);
const rain = (rainAt, departMinute = NINE) =>
  rainOnRoute({ schedule: scheduleFor(departMinute), route, rainAt });
const best = (rainAt, day = {}) =>
  bestDeparture({ departMinute: NINE, scheduleFor, route, rainAt, ...day });
const NONE = { none: true };

describe('rain on the way', () => {
  it('is from 11 to 12 where it rains everywhere then', () => {
    expect(rain(rainWhile([660, 720]))).toEqual({
      spells: [{ fromMinute: 660, toMinute: 720, fromKm: 100, toKm: 150 }],
      unknownMinutes: 0,
    });
  });

  it('is none on a dry day', () => {
    expect(rain(() => false)).toEqual({ spells: [], unknownMinutes: 0 });
  });

  it('is only where the rider is', () => {
    const inTheNorth = ({ lat }) => lat >= 49;

    expect(rain(inTheNorth).spells).toEqual([
      { fromMinute: 690, toMinute: 840, fromKm: 125, toKm: 250 },
    ]);
  });

  it('comes in spells, which end where nothing is known', () => {
    const rainAt = (_place, minute) => {
      if (minute >= 720 && minute < 750) return 'unknown';
      return minute >= 660 && minute < 780;
    };
    const found = rain(rainAt);

    expect(found.spells.map(({ fromMinute, toMinute }) => [fromMinute, toMinute])).toEqual([
      [660, 720],
      [750, 780],
    ]);
    expect(found.unknownMinutes).toBe(30);
    expect(wetMinutes(found)).toBe(90);
  });

  it('goes on past midnight', () => {
    const { spells } = rain(rainWhile([1410, 1470]), 1320);
    expect(spells).toEqual([{ fromMinute: 1410, toMinute: 1470, fromKm: 75, toKm: 125 }]);
  });

  it('may be looked for in longer steps', () => {
    const way = { schedule: scheduleFor(NINE), route, stepMinutes: 60 };
    const asked = [];
    rainOnRoute({ ...way, rainAt: (_place, minute) => asked.push(minute) > 99 });
    expect(asked).toEqual([540, 600, 660, 720, 780]);
  });

  it('is the wet, dry and unknown time and no more', () => {
    const answers = fc.array(fc.constantFrom(true, false, 'unknown'), {
      minLength: 200,
      maxLength: 200,
    });
    fc.assert(
      fc.property(answers, fc.integer({ min: 0, max: 1439 }), (byQuarter, departMinute) => {
        const rainAt = (_place, minute) => byQuarter[Math.floor(minute / 15)];
        const found = rain(rainAt, departMinute);
        const minutes = Array.from({ length: 300 }, (_, index) => departMinute + index);
        const count = (answer) =>
          minutes.filter((minute) => rainAt(SOUTH, minute) === answer).length;

        expect(wetMinutes(found)).toBe(count(true));
        expect(found.unknownMinutes).toBe(count('unknown'));
        found.spells.slice(1).forEach(({ fromMinute }, index) => {
          expect(fromMinute).toBeGreaterThan(found.spells[index].toMinute);
        });
      }),
    );
  });
});

describe('rain by either of two forecasts', () => {
  it.each([
    [true, false, true],
    [false, true, true],
    [true, 'unknown', true],
    ['unknown', true, true],
    [false, false, false],
    [false, 'unknown', false],
    ['unknown', false, false],
    ['unknown', 'unknown', 'unknown'],
  ])('is, by %s and %s, %s', (one, other, expected) => {
    expect(
      rainInEither(
        () => one,
        () => other,
      )(SOUTH, NINE),
    ).toBe(expected);
  });

  it('is asked for the same place and minute', () => {
    const isThere = (place, minute) => place === SOUTH && minute === NINE;
    const never = () => false;
    expect(rainInEither(isThere, never)(SOUTH, NINE)).toBe(true);
    expect(rainInEither(never, isThere)(SOUTH, NINE)).toBe(true);
  });
});

describe('rain of a picture for three hours', () => {
  /** The picture has rain from 8 to 11. */
  const seen = {
    rainAt: rainWhile([480, 660]),
    spanAt: () => ({ fromMinute: 480, toMinute: 660 }),
  };
  const wetAt = (byHours, minutes) =>
    minutes.map((minute) => rainByTheHour(seen, byHours)(SOUTH, minute));

  it('falls in the hour that the hourly values say', () => {
    expect(wetAt(rainWhile([600, 660]), [540, 600, 645])).toEqual([false, true, true]);
    expect(wetAt(rainWhile([480, 540]), [495, 540])).toEqual([true, false]);
  });

  it('may fall in each of them where they have none in these hours', () => {
    expect(wetAt(rainWhile([660, 720]), [480, 645])).toEqual([true, true]);
    expect(wetAt(() => 'unknown', [480])).toEqual([true]);
  });

  it('is only what the picture has', () => {
    expect(wetAt(rainWhile([660, 720]), [660])).toEqual([false]);
    const nothing = { ...seen, rainAt: () => 'unknown' };
    expect(rainByTheHour(nothing, () => true)(SOUTH, 480)).toBe('unknown');
  });

  it('is looked for where the rider is', () => {
    const elsewhere = ({ lat }) => lat > 49;
    expect(wetAt(elsewhere, [480])).toEqual([true]);
    expect(rainByTheHour(seen, elsewhere)({ lat: 50, lon: 7 }, 480)).toBe(true);
  });
});

describe('two forecasts', () => {
  const PLACES = [48, 48.4, 48.8, 49.2, 49.6, 50].map((lat) => ({ lat, lon: 7 }));
  const date = '2027-06-04';
  const disagree = (weather, rainAt, changes = {}) =>
    forecastsDisagree({
      ...{ schedule: scheduleFor(NINE), route, rainAt, date },
      forecast: forecastOf({ places: PLACES, weather }),
      ...changes,
    });
  const falling = (millimetres) => () => ({ precipitation: millimetres });
  const dry = () => false;

  it('do not agree where the picture is dry and half a millimetre falls', () => {
    expect(disagree(falling(0.5), dry)).toBe(true);
    expect(disagree(falling(0.4), dry)).toBe(false);
  });

  it('do not agree if it is so for a part of the way', () => {
    expect(disagree(rainBetween({ from: 11, to: 12 }), dry)).toBe(true);
    expect(disagree(rainBetween({ from: 14, to: 24 }), dry)).toBe(false);
  });

  it('say nothing against each other where one is wet or unknown', () => {
    expect(disagree(falling(2), () => true)).toBe(false);
    expect(disagree(falling(2), () => 'unknown')).toBe(false);
    expect(disagree(falling(2), dry, { forecast: new Map() })).toBe(false);
  });
});

describe('the best departure', () => {
  it('is when the rain is over', () => {
    expect(best(rainWhile([540, 720]))).toEqual({
      departMinute: 720,
      wetMinutes: 0,
      savedMinutes: 180,
    });
  });

  it('is before the rain where that is nearer', () => {
    // From 13:30: leaving at 8:30 instead of 9:00 arrives in time.
    expect(best(rainWhile([810, 1200]))).toMatchObject({ departMinute: 510, wetMinutes: 0 });
  });

  it('is the nearest of equals, and the earlier of two as near', () => {
    // Half an hour of rain at 9, only near the start.
    const rainAt = ({ lat }, minute) => lat < 48.15 && minute >= 540 && minute < 570;
    expect(best(rainAt)).toMatchObject({ departMinute: 510 });
    expect(best(rainAt, { earliest: 540 })).toMatchObject({ departMinute: 570 });
  });

  it('is offered from half an hour on that it saves', () => {
    expect(best(rainWhile([540, 555]))).toEqual(NONE);
    expect(best(rainWhile([540, 570]))).toMatchObject({ savedMinutes: 30 });
    const always = () => true;
    expect(best(always)).toEqual(NONE);
    expect(best(() => false)).toEqual(NONE);
  });

  it('saves enough also where it stays wet', () => {
    // It rains from 6 to 12 and from 15 on: leaving at 12 has two hours of rain instead of three.
    const from = { earliest: 720 };
    expect(best(rainWhile([360, 720], [900, 1440]), from)).toEqual({
      ...{ departMinute: 720, wetMinutes: 120, savedMinutes: 60 },
    });
    expect(best(rainWhile([360, 720], [840, 1440]), from)).toEqual(NONE);
    expect(best(rainWhile([360, 720], [870, 1440]), from)).toMatchObject({ savedMinutes: 30 });
  });

  it('does not lead into more danger than the plan', () => {
    const morning = rainWhile([540, 720]);
    const dangersFrom = (minute) => (schedule) => (schedule.arrivals[0] >= minute ? 2 : 1);

    // Twelve would be dry, but storms begin then.
    expect(best(morning, { dangersOf: dangersFrom(720) })).toMatchObject({ departMinute: 690 });
    expect(best(morning, { dangersOf: dangersFrom(570), earliest: 570 })).toEqual(NONE);
    expect(best(morning, { dangersOf: () => 1 })).toMatchObject({ departMinute: 720 });
  });

  it('is between six and one unless the day says otherwise', () => {
    const tried = [];
    best((_place, minute) => tried.push(minute) > 0, {
      scheduleFor: (minute) => {
        tried.push(`at ${minute}`);
        return scheduleFor(minute);
      },
    });
    const departures = tried.filter((entry) => typeof entry === 'string');
    expect(departures.slice(0, 2)).toEqual(['at 540', 'at 360']);
    expect(departures.at(-1)).toBe('at 780');
    expect(departures).toHaveLength(16);
  });

  it('is at a full or half hour, not before the earliest', () => {
    const morning = rainWhile([540, 720]);
    expect(best(morning, { earliest: 721 })).toMatchObject({ departMinute: 750 });
    expect(best(morning, { earliest: 720 })).toMatchObject({ departMinute: 720 });
    expect(best(morning, { latest: 719 })).toMatchObject({ departMinute: 690, wetMinutes: 30 });
  });

  it('arrives in time', () => {
    const morning = rainWhile([540, 720]);
    expect(best(morning, { latestArrival: 1020 })).toMatchObject({ departMinute: 720 });
    expect(best(morning, { latestArrival: 1019 })).toMatchObject({ departMinute: 690 });
    expect(best(morning, { latestArrival: 0 })).toEqual(NONE);
  });

  it('is not known where more than a quarter of the way is not', () => {
    // Of 300 minutes: 75 are a quarter.
    const unknownFor = (minutes) => (_place, minute) => {
      if (minute >= 840 - minutes && minute < 840) return 'unknown';
      return minute >= 540 && minute < 690;
    };
    expect(best(unknownFor(75))).not.toEqual(NONE);
    expect(best(unknownFor(90))).toEqual(NONE);
  });

  it('counts what is unknown as wet, and leaves out a start with too much of it', () => {
    // From 16:00 nobody knows anything.
    const rainAt = (_place, minute) => {
      if (minute >= 960) return 'unknown';
      return minute < 720;
    };
    expect(best(rainAt, { earliest: 720 })).toEqual({
      ...{ departMinute: 720, wetMinutes: 60, savedMinutes: 120 },
    });
    expect(best(rainAt, { earliest: 750 })).toEqual(NONE);
  });

  it('may have a quarter of the way unknown, and no more', () => {
    const unknownFrom = (from) => (_place, minute) => {
      if (minute >= from) return 'unknown';
      return minute < 720;
    };
    const at720 = { earliest: 720, latest: 720 };

    expect(best(unknownFrom(945), at720)).toMatchObject({ wetMinutes: 75, savedMinutes: 105 });
    expect(best(unknownFrom(930), at720)).toEqual(NONE);
  });

  it('is not looked for on a dry day', () => {
    const tried = [];
    const counting = (minute) => {
      tried.push(minute);
      return scheduleFor(minute);
    };
    best(() => false, { scheduleFor: counting });
    expect(tried).toEqual([NINE]);
  });

  it('never promises more than there is', () => {
    const quarters = fc.array(fc.constantFrom(true, false, false, 'unknown'), {
      minLength: 200,
      maxLength: 200,
    });
    fc.assert(
      fc.property(
        quarters,
        fc.integer({ min: 0, max: 1080 }),
        fc.integer({ min: 600, max: 1500 }),
        (byQuarter, departMinute, latestArrival) => {
          const rainAt = (_place, minute) => byQuarter[Math.floor(minute / 15)];
          const found = best(rainAt, { departMinute, latestArrival });
          const wetFrom = (minute) => {
            const { spells, unknownMinutes } = rain(rainAt, minute);
            return { wet: wetMinutes({ spells }), unknown: unknownMinutes };
          };
          const planned = wetFrom(departMinute);
          if (found.none) return;

          const { wet, unknown } = wetFrom(found.departMinute);
          expect(found.wetMinutes).toBe(wet + unknown);
          expect(found.savedMinutes).toBe(planned.wet - wet - unknown);
          expect(found.savedMinutes).toBeGreaterThanOrEqual(30);
          expect(found.departMinute + 300).toBeLessThanOrEqual(latestArrival);
          expect(found.departMinute % 30).toBe(0);
        },
      ),
    );
  });
});

describe('rain out of the hourly values', () => {
  it('makes the example of the plan', () => {
    const places = [48, 48.4, 48.8, 49.2, 49.6, 50].map((lat) => ({ lat, lon: 7 }));
    const forecast = forecastOf({ places, weather: rainBetween({ from: 11, to: 12 }) });
    const rainAt = rainFromHours({ forecast, date: '2027-06-04' });

    expect(rain(rainAt).spells).toMatchObject([{ fromMinute: 660, toMinute: 720 }]);
    expect(best(rainAt)).toMatchObject({ departMinute: 360, wetMinutes: 0 });
    expect(best(rainAt, { earliest: 540 })).toMatchObject({ departMinute: 720, wetMinutes: 0 });
  });
});
