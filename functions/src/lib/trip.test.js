'use strict';

const { readDays, routeDays } = require('./trip');
const { TRIP_BODY, TRIP_DAYS, TRIP_LINE_ID, DAY_IDS } = require('../../test/fixtures/trips');

const START = { name: 'Home', lat: 50, lon: 8 };
const OPEN = { kind: 'open' };
const HOME = { kind: 'start' };
const placeEnd = (lat, name = '') => ({ kind: 'place', name, lat, lon: 8 });
const night = (stayId) => ({ kind: 'stay', stayId });
const stopAt = (lat) => ({ id: 's', name: '', lat, lon: 8 });
const DEFAULTS = { ...TRIP_BODY.defaults, motorwayKm: 20, curvy: true };

/** Days named by their number, each with only what a test says of it. */
const tripOf = (days, changes = {}) => ({
  ...TRIP_BODY,
  startDate: undefined,
  start: START,
  defaults: DEFAULTS,
  stays: [],
  days: days.map((day, index) => ({ id: `d${index + 1}`, title: '', note: '', stops: [], ...day })),
  ...changes,
});
const readingOf = (days, changes) => readDays(tripOf(days, changes));
const wishesOf = (days, changes) => readingOf(days, changes).map(({ wish }) => wish);

describe('readDays', () => {
  it('reads the example as the app does', () => {
    expect(readDays(TRIP_BODY)).toStrictEqual(TRIP_DAYS);
  });

  it('has no dates without a first one, and counts on over months and leap days', () => {
    const days = [{ end: OPEN }, { end: OPEN }, { end: OPEN }];

    expect(readingOf(days)[0]).not.toHaveProperty('date');
    expect(readingOf(days, { startDate: '2028-02-28' }).map(({ date }) => date)).toEqual([
      '2028-02-28',
      '2028-02-29',
      '2028-03-01',
    ]);
  });

  it('leaves out a skipped day: the next one sets out from the night before it', () => {
    const days = readingOf(
      [
        { end: placeEnd(49) },
        { end: placeEnd(48), skipped: true },
        { end: placeEnd(47, 'Colmar') },
      ],
      { startDate: '2027-06-03' },
    );

    expect(days.map(({ dayId, date, from, to }) => ({ dayId, date, from, to }))).toEqual([
      { dayId: 'd1', date: '2027-06-03', from: START, to: { name: '', lat: 49, lon: 8 } },
      {
        dayId: 'd3',
        date: '2027-06-04',
        from: { name: '', lat: 49, lon: 8 },
        to: { name: 'Colmar', lat: 47, lon: 8 },
      },
    ]);
  });

  it('knows no way to an open end, nor away from one', () => {
    const [first, second, third] = readingOf([
      { end: OPEN },
      { end: placeEnd(48) },
      { end: placeEnd(47) },
    ]);

    expect(first).toEqual({ dayId: 'd1', kind: 'open', from: START, to: { unknown: true } });
    expect(second).toMatchObject({ kind: 'open', from: { unknown: true } });
    expect(second).not.toHaveProperty('wish');
    expect(third.kind).toBe('ride');
  });

  it('is open between two open ends, too, and never a rest', () => {
    expect(readingOf([{ end: OPEN }, { end: OPEN }])[1].kind).toBe('open');
  });

  it.each([
    ['a rest day where it starts and ends at one place', { end: HOME }, 'rest'],
    ['a loop once there is a stop', { end: HOME, stops: [stopAt(49)] }, 'loop'],
    ['a rest day at a place of the same position', { end: placeEnd(50, 'Garage') }, 'rest'],
    ['a ride when only the latitude is the same', { end: { ...placeEnd(50), lon: 9 } }, 'ride'],
    ['a ride when only the longitude is the same', { end: placeEnd(49) }, 'ride'],
  ])('is %s', (_title, day, kind) => {
    expect(readingOf([day])[0].kind).toBe(kind);
  });

  describe('a day on a line of the rider', () => {
    it('is a loop or a ride, whether its ends are known or not, and has no wish', () => {
      const line = { lineId: TRIP_LINE_ID };
      const days = readingOf([
        { ...line, end: HOME },
        { ...line, end: OPEN },
        { ...line, end: OPEN },
      ]);

      expect(days).toEqual([
        { dayId: 'd1', kind: 'loop', from: START, to: START, lineId: TRIP_LINE_ID },
        { dayId: 'd2', kind: 'ride', from: START, to: { unknown: true }, lineId: TRIP_LINE_ID },
        {
          dayId: 'd3',
          kind: 'ride',
          from: { unknown: true },
          to: { unknown: true },
          lineId: TRIP_LINE_ID,
        },
      ]);
    });
  });

  describe('a night spent near the hotel instead of in it', () => {
    const HUT = { name: 'Hut', lat: 46, lon: 8 };
    const stays = [
      { id: 'hotel', lat: 48, lon: 8, wakeUpAt: HUT },
      { id: 'other', lat: 47, lon: 8 },
    ];
    const HOTEL = { lat: 48, lon: 8 };

    it('lets the next day start there', () => {
      const [first, second] = readingOf([{ end: night('hotel') }, { end: night('other') }], {
        stays,
      });

      expect(first.to).toEqual(HOTEL);
      expect(second).toMatchObject({ from: HUT, to: { lat: 47, lon: 8 } });
    });

    it('does not when the rider comes back to the hotel', () => {
      const [, second] = readingOf(
        [{ end: night('hotel') }, { end: night('hotel'), stops: [stopAt(49)] }],
        { stays },
      );

      expect(second).toMatchObject({ kind: 'loop', from: HOTEL, to: HOTEL });
    });

    it('starts there on the way home, too', () => {
      const [, second] = readingOf([{ end: night('hotel') }, { end: HOME }], { stays });

      expect(second.from).toEqual(HUT);
    });
  });
});

describe('the wish of a day', () => {
  const ALONE = [{ end: placeEnd(49) }];
  const REST = { end: OPEN };

  it('rounds its places and what it avoids to the metre, and names none', () => {
    const [wish] = wishesOf([
      {
        end: placeEnd(48.1234567, 'Secret'),
        stops: [{ ...stopAt(49.000004), name: 'Secret' }],
        avoid: [{ lat: 49.5555555, lon: 8.0000001 }],
      },
    ]);

    expect(wish.places).toStrictEqual([
      { lat: 50, lon: 8 },
      { lat: 49, lon: 8 },
      { lat: 48.12346, lon: 8 },
    ]);
    expect(wish.avoid).toStrictEqual([{ lat: 49.55556, lon: 8 }]);
  });

  it("takes the trip's motorway on the first and the last day with a route alone", () => {
    const wishes = wishesOf([
      { end: HOME },
      { end: placeEnd(49) },
      { end: placeEnd(48) },
      { end: placeEnd(47) },
      { ...REST },
    ]);

    expect(wishes.map((wish) => wish && [wish.motorwayKm, wish.motorwayAt])).toEqual([
      undefined,
      [20, 'start'],
      [0, 'start'],
      [20, 'end'],
      undefined,
    ]);
  });

  it('spends it at both ends of a trip of one ride', () => {
    expect(wishesOf(ALONE)[0]).toMatchObject({ motorwayKm: 20, motorwayAt: 'both' });
  });

  it("goes by the day's own motorway before the trip's", () => {
    const wishes = wishesOf([
      { end: placeEnd(49), motorwayKm: 0, motorwayAt: 'both' },
      { end: placeEnd(48), motorwayKm: 5 },
      { end: placeEnd(47), motorwayKm: 6, motorwayAt: 'both' },
      { end: placeEnd(46), motorwayAt: 'start' },
    ]);

    expect(wishes.map(({ motorwayKm, motorwayAt }) => [motorwayKm, motorwayAt])).toEqual([
      [0, 'start'],
      [5, 'start'],
      [6, 'both'],
      [20, 'start'],
    ]);
  });

  it('is winding where the day or else the trip wants it, and never with a stop', () => {
    const end = placeEnd(49);
    const curvy = (day, defaults = DEFAULTS) => wishesOf([{ end, ...day }], { defaults })[0].curvy;

    expect(curvy({})).toBe(true);
    expect(curvy({ curvy: false })).toBe(false);
    expect(curvy({ curvy: true }, { ...DEFAULTS, curvy: false })).toBe(true);
    expect(curvy({ curvy: true, stops: [stopAt(49.5)] })).toBe(false);
  });

  it('avoids tolls and ferries where the day or else the trip wants that, on a transfer too', () => {
    const avoided = (day, defaults = DEFAULTS) => {
      const [wish] = wishesOf([{ end: placeEnd(49), ...day }], { defaults });
      return [wish.avoidTolls, wish.avoidFerries];
    };
    const neither = { ...DEFAULTS, avoidTolls: true, avoidFerries: true };

    expect(avoided({})).toEqual([false, false]);
    expect(avoided({ avoidTolls: true })).toEqual([true, false]);
    expect(avoided({ avoidFerries: true, transfer: true })).toEqual([false, true]);
    expect(avoided({}, neither)).toEqual([true, true]);
    expect(avoided({ avoidTolls: false }, neither)).toEqual([false, true]);
    expect(avoided({ avoidFerries: false }, neither)).toEqual([true, false]);
  });

  it('is the fastest way of a transfer, whatever else is set', () => {
    const [wish] = wishesOf([
      {
        end: placeEnd(49),
        transfer: true,
        curvy: true,
        motorwayKm: 40,
        motorwayAt: 'both',
        avoid: [{ lat: 49.5, lon: 8 }],
      },
    ]);

    expect(wish).toStrictEqual({
      places: [
        { lat: 50, lon: 8 },
        { lat: 49, lon: 8 },
      ],
      avoid: [{ lat: 49.5, lon: 8 }],
      motorwayKm: 0,
      motorwayAt: 'start',
      curvy: false,
      transfer: true,
      avoidTolls: false,
      avoidFerries: false,
    });
  });
});

describe('routeDays', () => {
  it('leaves out rest days and open ones', () => {
    const trip = { ...TRIP_BODY, days: [...TRIP_BODY.days, { ...TRIP_BODY.days[0], end: OPEN }] };

    expect(routeDays(trip).map(({ dayId }) => dayId)).toEqual([
      DAY_IDS.d1,
      DAY_IDS.d2,
      DAY_IDS.d4,
      DAY_IDS.d5,
      DAY_IDS.d6,
    ]);
  });
});
