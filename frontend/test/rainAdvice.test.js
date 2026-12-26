import { beforeEach, describe, expect, it } from 'vitest';
import { isToCome, rainAdvice } from '../src/lib/rainAdvice.js';
import { sunTimes } from '../src/lib/sunTimes.js';
import { weatherPlaces } from '../src/lib/weatherPlaces.js';
import { DAY_IDS, STAY_IDS, TRIP_BODY } from './trips.js';
import { forecastOf, known, knownTrip, RAIN, rainBetween } from './weather.setup.js';

const { d1, d2, d3 } = DAY_IDS;
const NONE = { none: true };

const morningRain = rainBetween({ from: 0, to: 11 });
const withDay = (dayId, changes, trip = TRIP_BODY) => ({
  ...trip,
  days: trip.days.map((day) => (day.id === dayId ? { ...day, ...changes } : day)),
});
const withStay = (stayId, changes) => ({
  ...TRIP_BODY,
  stays: TRIP_BODY.stays.map((stay) => (stay.id === stayId ? { ...stay, ...changes } : stay)),
});
/** After a look at the rain map of a day. */
const seen = (all, rainAt, changes = {}) => ({
  ...all,
  rainSeen: {
    ...{ dayId: d1, date: all.dates.get(d1), rainAt },
    spanAt: (minute) => ({ fromMinute: minute, toMinute: minute }),
    ...changes,
  },
});
const inTheMorning = (_, minute) => minute < 660;
const betterOf = (dayId, all) => rainAdvice(dayId, all).better?.departMinute;

describe('what the rain means for a day', () => {
  it('is nothing on a dry one', () => {
    expect(
      rainAdvice(
        d1,
        known(() => ({})),
      ),
    ).toEqual({
      ...{ rain: { spells: [], unknownMinutes: 0 }, looksDry: true, isDisputed: false },
    });
  });

  it('is where it falls, and the start that spares it', () => {
    const { rain, looksDry, better } = rainAdvice(d1, known(morningRain));

    expect(rain.spells).toMatchObject([{ fromMinute: 540, toMinute: 660 }]);
    expect(looksDry).toBe(false);
    expect(better).toEqual({ departMinute: 660, wetMinutes: 0, savedMinutes: 120 });
  });

  it('is only the rain where no start is better', () => {
    const advice = rainAdvice(
      d1,
      known(() => RAIN),
    );
    expect(advice.rain.spells).toHaveLength(1);
    expect(advice).not.toHaveProperty('better');
  });

  it('is not known without a forecast, which is not dry', () => {
    const all = { ...known(morningRain), forecast: new Map() };
    const { rain, looksDry } = rainAdvice(d1, all);

    expect(rain.spells).toEqual([]);
    expect(rain.unknownMinutes).toBeGreaterThan(0);
    expect(looksDry).toBe(false);
  });

  it('is nothing to say without a route, a date or hours to rely on', () => {
    const all = known(morningRain);

    expect(rainAdvice(d3, all)).toEqual(NONE);
    expect(rainAdvice(d1, { ...all, routes: new Map() })).toEqual(NONE);
    expect(rainAdvice(d1, { ...all, schedules: new Map() })).toEqual(NONE);
    expect(rainAdvice(d1, { ...all, dates: new Map() })).toEqual(NONE);
    expect(rainAdvice(d1, { ...all, today: '2027-06-04' })).toEqual(NONE);
    expect(rainAdvice(d1, { ...all, today: '2027-05-27' })).not.toEqual(NONE);
    expect(rainAdvice(d1, { ...all, today: '2027-05-26' })).toEqual(NONE);
  });

  it('is wet where the rain map has rain, also if the hourly values have none', () => {
    const all = known(() => ({}));
    const { rain, looksDry, better, isDisputed } = rainAdvice(d1, seen(all, inTheMorning));

    expect(rain.spells).toMatchObject([{ fromMinute: 540, toMinute: 660 }]);
    expect(looksDry).toBe(false);
    expect(better).toMatchObject({ departMinute: 660, wetMinutes: 0 });
    expect(isDisputed).toBe(false);
  });

  it('stays wet, but disputed, where the rain map has none', () => {
    const all = known(morningRain);
    const { rain, isDisputed } = rainAdvice(
      d1,
      seen(all, () => false),
    );

    expect(rain).toEqual(rainAdvice(d1, all).rain);
    expect(isDisputed).toBe(true);
    expect(rainAdvice(d1, all).isDisputed).toBe(false);
  });

  it('is by the hour also where a picture sums up several', () => {
    const all = known(rainBetween({ from: 10, to: 11 }));
    const spanAt = () => ({ fromMinute: 480, toMinute: 660 });

    expect(rainAdvice(d1, seen(all, inTheMorning, { spanAt })).rain).toEqual(
      rainAdvice(d1, all).rain,
    );
  });

  it('is not spared by riding into a storm', () => {
    const stormy = (from) => (moment) => ({
      ...morningRain(moment),
      ...(moment.hour > from && { wind_gusts_10m: 90 }),
    });
    const { arrivals } = known(morningRain).schedules.get(d1);
    const arriveHour = Math.ceil(arrivals.at(-1) / 60);

    // Half an hour later still arrives before it, two hours later do not.
    expect(betterOf(d1, known(stormy(arriveHour)))).toBe(570);
    expect(betterOf(d1, known(stormy(11)))).toBe(660);
  });

  it('takes nothing from the rain map of another day, or of the same day at another date', () => {
    const all = known(() => ({}));

    expect(rainAdvice(d1, seen(all, inTheMorning, { dayId: d2 })).looksDry).toBe(true);
    expect(rainAdvice(d1, seen(all, inTheMorning, { date: '2027-06-01' })).looksDry).toBe(true);
  });

  it('is dry only if it looks so everywhere on the way', () => {
    const nobodyKnows = () => 'unknown';
    expect(
      rainAdvice(
        d1,
        seen(
          known(() => ({})),
          nobodyKnows,
        ),
      ).looksDry,
    ).toBe(true);
    const all = { ...known(morningRain), forecast: new Map() };
    expect(rainAdvice(d1, seen(all, nobodyKnows)).looksDry).toBe(false);
  });
});

describe('today', () => {
  const at = (nowMinute, weather = morningRain) =>
    known(weather, { today: '2027-06-03', from: '2027-06-03', nowMinute });
  let arrival;
  beforeEach(() => {
    arrival = knownTrip(TRIP_BODY).schedules.get(d1).arrivals.at(-1);
  });

  it('has no start that is over', () => {
    // Rain from 11 to 12 is spared before it, but not by leaving two hours ago.
    const noon = rainBetween({ from: 11, to: 13 });
    expect(betterOf(d1, at(300, noon))).toBeLessThan(540);
    expect(betterOf(d1, at(539, noon))).toBeGreaterThan(540);
    expect(betterOf(d1, at(539))).toBe(660);
  });

  it('has none in the night, and tomorrow has all of them', () => {
    const fromEight = rainBetween({ from: 9, to: 24 });
    expect(betterOf(d1, at(60, fromEight))).toBe(360);
    const evening = known(fromEight, { today: '2027-06-02', nowMinute: 1200 });
    expect(betterOf(d1, evening)).toBe(360);
  });

  it('is still to come until the departure', () => {
    const on = (today, nowMinute) => isToCome(d1, { ...known(morningRain), today, nowMinute });

    expect(on('2027-06-02', 1400)).toBe(true);
    expect(on('2027-06-03', 539)).toBe(true);
    expect(on('2027-06-03', 540)).toBe(false);
    expect(on('2027-06-04', 0)).toBe(false);
    expect(isToCome(d1, { ...known(morningRain), dates: new Map() })).toBe(false);
  });

  it('has only the rain that is still ahead', () => {
    expect(rainAdvice(d1, at(600)).rain.spells).toMatchObject([{ fromMinute: 600, toMinute: 660 }]);
    expect(rainAdvice(d1, at(660))).toMatchObject({ rain: { spells: [] }, looksDry: true });
    // Tomorrow's ride begins at nine, whatever the clock says now.
    const evening = known(morningRain, { today: '2027-06-02', nowMinute: 1200 });
    expect(rainAdvice(d1, evening).rain.spells).toMatchObject([{ fromMinute: 540 }]);
  });

  it('has none for who is on the way, but the rain', () => {
    const advice = rainAdvice(d1, at(540));

    expect(advice).not.toHaveProperty('better');
    expect(advice.rain.spells).toHaveLength(1);
  });

  it('says nothing of rain that is over', () => {
    expect(rainAdvice(d1, at(659)).rain.spells).toMatchObject([{ fromMinute: 645, toMinute: 660 }]);
    expect(rainAdvice(d1, at(660))).toMatchObject({ rain: { spells: [] }, looksDry: true });
    // The evening before, the same hour is still to come.
    const evening = known(morningRain, { today: '2027-06-02', nowMinute: 1200 });
    expect(rainAdvice(d1, evening).rain.spells).toHaveLength(1);
  });

  it('has nothing any more after the arrival', () => {
    expect(rainAdvice(d1, at(arrival - 1))).not.toEqual(NONE);
    expect(rainAdvice(d1, at(arrival))).toEqual(NONE);
    expect(rainAdvice(d2, at(arrival))).not.toEqual(NONE);
  });
});

describe('the arrival', () => {
  /** It rains until 11: leaving then is dry, and arrives about seven hours later. */
  const arriving = (changes) =>
    known(morningRain, { trip: withStay(STAY_IDS.W, { checkInFromMinute: 900, ...changes }) });
  let length;
  beforeEach(() => {
    const { arrivals } = arriving({}).schedules.get(d1);
    length = arrivals.at(-1) - arrivals[0];
  });

  it('stays before the check-in closes', () => {
    expect(betterOf(d1, arriving({ checkInUntilMinute: 660 + length }))).toBe(660);
    expect(betterOf(d1, arriving({ checkInUntilMinute: 660 + length - 1 }))).toBe(630);
    expect(betterOf(d1, arriving({ checkInUntilMinute: undefined }))).toBe(660);
    // One in the night, after midnight.
    expect(betterOf(d1, arriving({ checkInUntilMinute: 60 }))).toBe(660);
  });

  it('does not depend on the check-in where the key is there already', () => {
    const trip = withStay(STAY_IDS.C, { checkInFromMinute: 300, checkInUntilMinute: 301 });
    const loop = known(morningRain, { trip });

    expect(betterOf(DAY_IDS.d4, loop)).toBe(660);
    expect(betterOf(d2, loop)).toBeUndefined();
  });

  it('stays before sunset, by the clock of the date', () => {
    const rainUntilOne = rainBetween({ from: 0, to: 13 });
    // Summer time begins on 28 March: the sun sets an hour later by the clock.
    const inSpring = (startDate) => {
      const [{ stops }] = TRIP_BODY.days;
      const trip = {
        ...withDay(
          d1,
          { stops: [{ ...stops[0], visitMinutes: 270 }] },
          withStay(STAY_IDS.W, { checkInUntilMinute: undefined }),
        ),
        startDate,
      };
      const dry = knownTrip(trip, { today: '2027-03-26' });
      const offsetHours = 1;
      const from = '2027-03-26';
      const places = weatherPlaces(dry);
      return {
        ...dry,
        forecast: forecastOf({ places, from, weather: rainUntilOne, offsetHours }),
      };
    };
    const latestOn = (date, utcOffsetMinutes) => {
      const { setMinute } = sunTimes({ ...TRIP_BODY.stays[0], date, utcOffsetMinutes });
      return Math.min(780, Math.floor((setMinute - length - 240) / 30) * 30);
    };

    expect(betterOf(d1, inSpring('2027-03-27'))).toBe(latestOn('2027-03-27', 60));
    expect(betterOf(d1, inSpring('2027-03-28'))).toBe(latestOn('2027-03-28', 120));
    expect(latestOn('2027-03-28', 120)).toBeGreaterThan(latestOn('2027-03-27', 60));
  });

  it('has no sunset to wait for in a northern summer', () => {
    const [first] = TRIP_BODY.days;
    const trip = withDay(
      d1,
      { stops: [], end: { kind: 'place', name: 'Alta', lat: 69.97, lon: 23.27 } },
      { ...TRIP_BODY, start: { name: 'Kautokeino', lat: 69.01, lon: 23.04 }, days: [first] },
    );
    expect(betterOf(d1, known(morningRain, { trip }))).toBe(660);
  });

  it('is not known where no forecast reaches the end', () => {
    const all = known(morningRain);
    const forecast = new Map([...all.forecast].filter(([key]) => !key.startsWith('49.0')));

    expect(betterOf(d1, all)).toBe(660);
    expect(betterOf(d1, { ...all, forecast: new Map([...forecast].slice(0, 1)) })).toBeUndefined();
    // Not even if the pictures know all about the rain.
    const rainAt = (_place, minute) => minute < 660;
    expect(betterOf(d1, { ...all, rainAt })).toBe(660);
    expect(betterOf(d1, { ...all, rainAt, forecast: new Map() })).toBeUndefined();
  });

  it('is not offered on the word of the rain map alone, which knows no sunset', () => {
    const all = { ...known(() => ({})), forecast: new Map() };
    const advice = rainAdvice(d1, seen(all, inTheMorning));

    expect(advice.rain.spells).toHaveLength(1);
    expect(advice).not.toHaveProperty('better');
  });
});
