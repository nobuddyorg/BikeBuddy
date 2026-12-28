'use strict';

const { randomUUID } = require('node:crypto');
const { collectionSchema, newCollectionSchema } = require('./collection');
const {
  MAX_TRIP_DAYS,
  MAX_ROUTE_DAYS,
  MAX_DAY_STOPS,
  MAX_DAY_TOURS,
  MAX_TRIP_STAYS,
  MAX_TRIP_IDEAS,
  MAX_AVOIDED,
  FUEL_RANGE_KM,
} = require('./tripSchema');
const {
  TRIP_ID,
  TRIP_LINE_ID,
  TRIP_BODY,
  DAY_IDS,
  STAY_IDS,
  STOP_IDS,
  fullTripBody,
} = require('../../test/fixtures/trips');

const PLACE = { name: 'Colmar', lat: 48.1, lon: 7.4 };
const AREA = { countryCode: 'FR', regionCodes: ['FR-68', 'FR-67'] };
const POSITION = { lat: 48.1, lon: 7.4 };
const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999';
const IDEA = { id: UNKNOWN_ID, name: 'Museum', note: '' };
const [DAY] = TRIP_BODY.days;
const [STAY, CANAL, LAKE] = TRIP_BODY.stays;
const OPEN_DAY = { ...DAY, stops: [], end: { kind: 'open' } };

const tripWith = (change) => ({ ...TRIP_BODY, ...change });
const withDay = (change) => ({ days: [{ ...DAY, ...change }, ...TRIP_BODY.days.slice(1)] });
const withStop = (change) => withDay({ stops: [{ ...DAY.stops[0], ...change }] });
const withStay = (change) => ({ stays: [{ ...STAY, ...change }, CANAL, LAKE] });
const withDefaults = (change) => ({ defaults: { ...TRIP_BODY.defaults, ...change } });
const accepts = (change) => collectionSchema.safeParse(tripWith(change)).success;
const manyIds = (count) => Array.from({ length: count }, () => randomUUID());
const many = (count, item) => Array.from({ length: count }, () => ({ ...item, id: randomUUID() }));

describe('the schema of a trip', () => {
  it('keeps the example, and a trip with every list at its limit, as they are', () => {
    expect(collectionSchema.parse(TRIP_BODY)).toStrictEqual(TRIP_BODY);
    expect(collectionSchema.parse(fullTripBody())).toStrictEqual(fullTripBody());
  });

  it('keeps everything a day, a stay and an idea can hold', () => {
    const ride = {
      stops: [
        { id: UNKNOWN_ID, ...PLACE, ...AREA, visitMinutes: 0, through: true, filledUp: true },
      ],
      motorwayKm: 5.5,
      motorwayAt: 'both',
      curvy: false,
      avoidTolls: true,
      avoidFerries: false,
      avoid: [POSITION],
    };
    const trip = tripWith({
      ...withDay({
        ...ride,
        stops: DAY.stops,
        departMinute: 480,
        breakMinutes: 30,
        transfer: true,
        optional: true,
        skipped: true,
        planB: ride,
        tourIds: [TRIP_ID],
        done: [DAY.stops[0].id],
        skippedStops: [],
      }),
      ...withStay({ alternativeTo: STAY_IDS.C, wakeUpAt: { ...PLACE, ...AREA }, ...AREA }),
      ...withDefaults({ fuelRangeKm: 280 }),
      start: { ...PLACE, ...AREA },
      ideas: [{ id: TRIP_ID, name: 'Museum', note: 'On Monday', ...POSITION }],
    });

    expect(collectionSchema.parse(trip)).toStrictEqual(trip);
  });

  it('takes a tick at a stop that another device has taken out since', () => {
    expect(accepts(withDay({ done: [UNKNOWN_ID], skippedStops: [UNKNOWN_ID] }))).toBe(true);
  });

  it('is new with the id it is to have', () => {
    const creation = { ...TRIP_BODY, id: TRIP_ID };

    expect(newCollectionSchema.parse(creation)).toStrictEqual(creation);
    expect(newCollectionSchema.safeParse(TRIP_BODY).success).toBe(false);
    expect(newCollectionSchema.safeParse({ ...creation, userId: 'u2' }).success).toBe(false);
  });

  it('trims every text', () => {
    const { name, description, start, days, stays, ideas } = collectionSchema.parse(
      tripWith({
        name: ' Vosges ',
        description: ' Six ',
        start: { ...PLACE, name: ' Home ' },
        ...withDay({
          title: ' Out ',
          note: ' Rain ',
          end: { kind: 'place', ...PLACE, name: ' C ' },
        }),
        ...withStay({
          name: ' Hotel ',
          address: ' Rue ',
          note: ' Garage ',
          phone: ' 0123 ',
          website: ' https://hotel.example ',
        }),
        ideas: [{ ...IDEA, name: ' Museum ', note: ' Monday ' }],
      }),
    );

    expect([name, description, start.name, days[0].title, days[0].note, days[0].end.name]).toEqual([
      'Vosges',
      'Six',
      'Home',
      'Out',
      'Rain',
      'C',
    ]);
    expect(stays[0]).toMatchObject({
      name: 'Hotel',
      address: 'Rue',
      note: 'Garage',
      phone: '0123',
      website: 'https://hotel.example',
    });
    expect(ideas[0]).toMatchObject({ name: 'Museum', note: 'Monday' });
  });

  it('mends every text cut within an emoji, which would otherwise never be saved', () => {
    const cut = 'https://a.example/🏍'.slice(0, -1);
    const texts = JSON.stringify(
      collectionSchema.parse(
        tripWith({
          name: cut,
          description: cut,
          start: { ...PLACE, name: cut },
          ...withDay({ title: cut, note: cut, end: { kind: 'place', ...PLACE, name: cut } }),
          ...withStay({ name: cut, address: cut, note: cut, website: cut }),
          ideas: [{ ...IDEA, name: cut, note: cut }],
        }),
      ),
    );

    expect(texts.split('https://a.example/\ufffd')).toHaveLength(13);
    expect(texts).not.toContain(String.raw`\ud83c`);
  });

  it.each([
    'name',
    'description',
    'start',
    'defaults',
    'days',
    'stays',
    'ideas',
    'calendarSequence',
  ])('refuses a trip without %s, which a save would otherwise empty', (field) => {
    expect(accepts({ [field]: undefined })).toBe(false);
  });

  it('takes a nameless start, day, stop and stay, but no nameless trip or idea', () => {
    const nameless = {
      start: { ...PLACE, name: '' },
      ...withDay({ title: '', stops: [{ ...DAY.stops[0], name: '' }] }),
      ...withStay({ name: '', address: '' }),
    };

    expect(accepts(nameless)).toBe(true);
    expect(accepts({ name: ' ' })).toBe(false);
    expect(accepts({ ideas: [{ ...IDEA, name: ' ' }] })).toBe(false);
  });

  it.each([
    ['the trip', { rule: 1 }],
    ['the start', { start: { ...PLACE, address: 'x' } }],
    ['the defaults', withDefaults({ speed: 90 })],
    ['a day', withDay({ date: '2027-06-03' })],
    ['a stop', withStop({ note: 'x' })],
    ['an end at a hotel', withDay({ end: { kind: 'stay', stayId: STAY_IDS.W, name: 'x' } })],
    ['an end at the start', withDay({ end: { kind: 'start', name: 'x' } })],
    ['an end at a place', withDay({ end: { kind: 'place', ...PLACE, note: 'x' } })],
    ['an open end', withDay({ end: { kind: 'open', name: 'x' } })],
    ['plan B', withDay({ planB: { stops: [], end: { kind: 'open' } } })],
    ['a closed point', withDay({ avoid: [PLACE] })],
    ['a stay', withStay({ email: 'x' })],
    ['a price', withStay({ price: { amount: 1, currency: 'EUR', perNight: true } })],
    ['a place to wake up at', withStay({ wakeUpAt: { ...PLACE, note: 'x' } })],
    ['an idea', { ideas: [{ ...IDEA, website: 'x' }] }],
  ])('refuses a field it does not know in %s', (_title, change) => {
    expect(accepts(change)).toBe(false);
  });

  it.each([
    ['a ride that is no id', withDay({ tourIds: ['x'] })],
    ['a ride twice on a day', withDay({ tourIds: [TRIP_ID, TRIP_ID] })],
    ['a ride on two days', { days: TRIP_BODY.days.map((day) => ({ ...day, tourIds: [TRIP_ID] })) }],
    ['a ticked stop that is no id', withDay({ done: [1] })],
    ['a stop ticked twice', withDay({ done: [STOP_IDS.a, STOP_IDS.a] })],
    ['a stop left out twice', withDay({ skippedStops: [STOP_IDS.a, STOP_IDS.a] })],
    [
      'a tick in plan B, whose stops are ticked in the day',
      withDay({ planB: { stops: [], done: [] } }),
    ],
    ['an end of a kind it does not know', withDay({ end: { kind: 'ferry' } })],
    ['a day without its end', withDay({ end: undefined })],
    ['a day without its stops', withDay({ stops: undefined })],
    ['a stop off the globe', withStop({ lat: 91 })],
    ['a motorway in the middle', withDay({ motorwayKm: 5, motorwayAt: 'middle' })],
    ['a status it does not know', withStay({ status: 'paid' })],
    ['a transfer that is none', withDay({ transfer: false })],
    ['an optional day that is not', withDay({ optional: false })],
    ['a skipped day that is not', withDay({ skipped: false })],
    ['a stop ridden through that is not', withStop({ through: false })],
    ['a tank that is not full', withStop({ filledUp: false })],
    ['a country by its name', withStop({ countryCode: 'France' })],
    ['a country in small letters', withStop({ countryCode: 'fr' })],
    ['no region where some are named', withStop({ regionCodes: [] })],
    ['a region twice', withStop({ regionCodes: ['FR-68', 'FR-68'] })],
    ['a region without its country', withStop({ regionCodes: ['68'] })],
    ['a region that is too long', withStop({ regionCodes: ['FR-6800'] })],
    ['no closed point where some are named', withDay({ avoid: [] })],
    ['a trip without a day', { days: [] }],
    ['half a calendar sequence', { calendarSequence: 0.5 }],
    ['a calendar sequence below 0', { calendarSequence: -1 }],
  ])('refuses %s', (_title, change) => {
    expect(accepts(change)).toBe(false);
  });
});

describe('the limits of a trip', () => {
  it('are those the app goes by', () => {
    const lists = [MAX_TRIP_DAYS, MAX_ROUTE_DAYS, MAX_DAY_STOPS, MAX_TRIP_STAYS, MAX_TRIP_IDEAS];

    expect([...lists, MAX_AVOIDED, MAX_DAY_TOURS]).toEqual([42, 28, 8, 60, 60, 5, 5]);
    expect(FUEL_RANGE_KM).toEqual({ min: 50, max: 1000 });
  });

  const text = (length) => 'x'.repeat(length);
  const place = (length) => ({ ...PLACE, name: text(length) });

  it.each([
    ['days', MAX_TRIP_DAYS, (count) => ({ days: many(count, OPEN_DAY) })],
    [
      'days with a route',
      MAX_ROUTE_DAYS,
      (count) => ({
        days: [
          ...many(1, OPEN_DAY),
          ...many(count, { ...DAY, stops: [], end: { kind: 'open' }, lineId: TRIP_LINE_ID }),
        ],
      }),
    ],
    ['stops of a day', MAX_DAY_STOPS, (count) => withDay({ stops: many(count, PLACE) })],
    ['stops of plan B', 8, (count) => withDay({ planB: { stops: many(count, PLACE) } })],
    ['rides of a day', MAX_DAY_TOURS, (count) => withDay({ tourIds: manyIds(count) })],
    // As many as the day and its plan B have stops.
    ['stops ticked off', 16, (count) => withDay({ done: manyIds(count) })],
    ['stops left out', 16, (count) => withDay({ skippedStops: manyIds(count) })],
    ['closed points', MAX_AVOIDED, (count) => withDay({ avoid: Array(count).fill(POSITION) })],
    [
      'stays',
      MAX_TRIP_STAYS,
      (count) => ({ stays: [...TRIP_BODY.stays, ...many(count - 3, LAKE)] }),
    ],
    ['ideas', MAX_TRIP_IDEAS, (count) => ({ ideas: many(count, IDEA) })],
    ['nights booked', 42, (bookedNights) => withStay({ bookedNights })],
    ['minutes of a visit', 1440, (visitMinutes) => withStop({ visitMinutes })],
    ['the minute the trip departs', 1439, (departMinute) => withDefaults({ departMinute })],
    ['the minute a day departs', 1439, (departMinute) => withDay({ departMinute })],
    ['the minute check-in starts', 1439, (minute) => withStay({ checkInFromMinute: minute })],
    ['the minute check-in ends', 1439, (minute) => withStay({ checkInUntilMinute: minute })],
    ['the minute check-out ends', 1439, (minute) => withStay({ checkOutUntilMinute: minute })],
    ['minutes of break in the trip', 120, (breakMinutes) => withDefaults({ breakMinutes })],
    ['minutes of break in a day', 120, (breakMinutes) => withDay({ breakMinutes })],
    ['motorway of the trip', 100, (motorwayKm) => withDefaults({ motorwayKm })],
    ['motorway of a day', 100, (motorwayKm) => withDay({ motorwayKm })],
    ['motorway of plan B', 100, (motorwayKm) => withDay({ planB: { stops: [], motorwayKm } })],
    ['hours of a long day', 24, (longDayHours) => withDefaults({ longDayHours })],
    ['kilometres on a full tank', 1000, (fuelRangeKm) => withDefaults({ fuelRangeKm })],
    [
      'regions of a place',
      6,
      (count) =>
        withStop({ regionCodes: Array.from({ length: count }, (_, index) => `FR-${index}`) }),
    ],
    ['a price', 1_000_000, (amount) => withStay({ price: { amount, currency: 'EUR' } })],
    ['the name of the trip', 200, (length) => ({ name: text(length) })],
    ['the description', 2000, (length) => ({ description: text(length) })],
    ['the name of the start', 200, (length) => ({ start: place(length) })],
    ['the title of a day', 200, (length) => withDay({ title: text(length) })],
    ['the note of a day', 2000, (length) => withDay({ note: text(length) })],
    ['the name of a stop', 200, (length) => withStop({ name: text(length) })],
    ['the name of an end', 200, (length) => withDay({ end: { kind: 'place', ...place(length) } })],
    ['the name of a stay', 200, (length) => withStay({ name: text(length) })],
    ['the address of a stay', 200, (length) => withStay({ address: text(length) })],
    ['the note of a stay', 2000, (length) => withStay({ note: text(length) })],
    ['where the rider wakes up', 200, (length) => withStay({ wakeUpAt: place(length) })],
    ['the name of an idea', 200, (length) => ({ ideas: [{ ...IDEA, name: text(length) }] })],
    ['the note of an idea', 2000, (length) => ({ ideas: [{ ...IDEA, note: text(length) }] })],
    ['a phone number', 30, (length) => withStay({ phone: '1'.repeat(length) })],
    ['a link', 500, (length) => withStay({ website: 'https://a.example/'.padEnd(length, 'x') })],
  ])('accepts %s up to %i and none past it', (_title, limit, changeWith) => {
    expect([accepts(changeWith(limit)), accepts(changeWith(limit + 1))]).toEqual([true, false]);
  });

  it.each([
    ['nights booked', 1, (bookedNights) => withStay({ bookedNights })],
    ['minutes of a visit', 0, (visitMinutes) => withStop({ visitMinutes })],
    ['the minute of departure', 0, (departMinute) => withDay({ departMinute })],
    ['minutes of break in the trip', 0, (breakMinutes) => withDefaults({ breakMinutes })],
    ['minutes of break in a day', 0, (breakMinutes) => withDay({ breakMinutes })],
    ['motorway of a day', 0, (motorwayKm) => withDay({ motorwayKm })],
    ['hours of a long day', 1, (longDayHours) => withDefaults({ longDayHours })],
    ['kilometres on a full tank', 50, (fuelRangeKm) => withDefaults({ fuelRangeKm })],
    ['a price', 0, (amount) => withStay({ price: { amount, currency: 'EUR' } })],
  ])('accepts %s down to %i and none below it', (_title, limit, changeWith) => {
    expect([accepts(changeWith(limit)), accepts(changeWith(limit - 1))]).toEqual([true, false]);
  });

  it('counts whole minutes, and takes part of a motorway kilometre', () => {
    expect(accepts(withDay({ departMinute: 480.5 }))).toBe(false);
    expect(accepts(withDay({ breakMinutes: 0.5 }))).toBe(false);
    expect(accepts(withDefaults({ fuelRangeKm: 99.5 }))).toBe(false);
    expect(accepts(withDefaults({ breakMinutes: 0.5 }))).toBe(false);
    expect(accepts(withStop({ visitMinutes: 0.5 }))).toBe(false);
    expect(accepts(withStay({ bookedNights: 1.5 }))).toBe(false);
    expect(accepts(withDay({ motorwayKm: 0.5 }))).toBe(true);
  });

  // Every kind of text once, then notes up to the limit.
  it('accepts 100,000 characters of text in all and not one more', () => {
    const LENGTHS = { name: 10, note: 11, phone: 12, website: 20 };
    const named = { ...PLACE, name: text(LENGTHS.name) };
    const stop = () => ({ ...named, id: randomUUID() });
    const tripWithNotes = (rest) =>
      tripWith({
        name: text(100),
        description: text(100),
        start: { ...PLACE, name: text(100) },
        days: [
          {
            ...OPEN_DAY,
            title: text(100),
            note: text(100),
            stops: [stop()],
            planB: { stops: [stop()] },
            end: { kind: 'place', ...named },
          },
          ...many(20, { ...OPEN_DAY, note: text(2000) }),
        ],
        stays: [
          {
            ...LAKE,
            name: text(100),
            address: text(100),
            note: text(100),
            phone: '1'.repeat(LENGTHS.phone),
            website: 'https://a.example/'.padEnd(LENGTHS.website, 'x'),
            wakeUpAt: named,
          },
          ...many(28, { ...LAKE, name: '', note: text(2000) }),
        ],
        ideas: [{ ...IDEA, name: text(100), note: text(rest) }],
      });
    // 48 full notes, nine texts of 100 characters, four names of 10, the phone and the link.
    const rest = 100_000 - 48 * 2000 - 9 * 100 - 4 * 10 - LENGTHS.phone - LENGTHS.website;
    const [half, other] = [Math.floor(rest / 2), Math.ceil(rest / 2)];
    const acceptsRest = (length) => {
      const trip = tripWithNotes(half);
      trip.ideas.push({ id: randomUUID(), name: 'x', note: text(length - 1) });
      return collectionSchema.safeParse(trip).success;
    };

    expect([acceptsRest(other), acceptsRest(other + 1)]).toEqual([true, false]);
  });
});

describe('what the parts of a trip say of each other', () => {
  const duplicate = (id) => ({ ...IDEA, id });

  it.each([
    ['two days', { days: [DAY, { ...OPEN_DAY, id: DAY.id }] }],
    ['a stop and an idea', { ideas: [duplicate(STOP_IDS.a)] }],
    ['a stop of plan B and a stop', withDay({ planB: { stops: DAY.stops } })],
    ['a stay and an idea', { ideas: [duplicate(STAY_IDS.W)] }],
    ['a day and an idea', { ideas: [duplicate(DAY_IDS.d1)] }],
    ['two ideas', { ideas: [IDEA, IDEA] }],
  ])('refuses one id for %s', (_title, change) => {
    expect(accepts(change)).toBe(false);
  });

  it.each([
    ['a day', withDay({ id: 'd1' })],
    ['a stop', withStop({ id: 's1' })],
    ['a stay', { stays: [...TRIP_BODY.stays, { ...LAKE, id: 'h1' }] }],
    ['an idea', { ideas: [{ ...IDEA, id: 'i1' }] }],
    ['the line of a day', withDay({ stops: [], lineId: 'l1' })],
  ])('refuses an id of %s that is no UUID', (_title, change) => {
    expect(accepts(change)).toBe(false);
  });

  it('refuses a night, or an alternative, at a stay that is not there', () => {
    expect(accepts(withDay({ end: { kind: 'stay', stayId: UNKNOWN_ID } }))).toBe(false);
    expect(accepts(withDay({ end: { kind: 'stay', stayId: STAY_IDS.T } }))).toBe(true);
    expect(accepts(withStay({ alternativeTo: UNKNOWN_ID }))).toBe(false);
    expect(accepts(withStay({ alternativeTo: STAY_IDS.C }))).toBe(true);
    expect(accepts(withStay({ alternativeTo: STAY_IDS.W }))).toBe(false);
  });

  it('refuses half a booking and half a position', () => {
    expect(accepts(withStay({ bookedFrom: undefined }))).toBe(false);
    expect(accepts(withStay({ bookedNights: undefined }))).toBe(false);
    expect(accepts(withStay({ bookedFrom: undefined, bookedNights: undefined }))).toBe(true);
    expect(accepts({ ideas: [{ ...IDEA, lat: 48 }] })).toBe(false);
    expect(accepts({ ideas: [{ ...IDEA, lon: 7 }] })).toBe(false);
    expect(accepts({ ideas: [{ ...IDEA, ...POSITION }] })).toBe(true);
  });

  it('refuses a line together with anything that asks for another road', () => {
    const line = { stops: [], lineId: TRIP_LINE_ID };

    expect(accepts(withDay(line))).toBe(true);
    for (const setting of [
      { stops: DAY.stops },
      { transfer: true },
      { curvy: false },
      { motorwayKm: 0 },
      { motorwayAt: 'start' },
      { avoid: [POSITION] },
      { avoidTolls: false },
      { avoidFerries: true },
    ]) {
      expect(accepts(withDay({ ...line, ...setting }))).toBe(false);
    }
  });
});

describe('the dates, links and phone numbers of a trip', () => {
  it.each([
    ['2000-01-01', true],
    ['2100-12-31', true],
    ['2028-02-29', true],
    ['1999-12-31', false],
    ['2101-01-01', false],
    ['2027-02-29', false],
    ['2027-6-3', false],
    ['2027-06-03T00:00:00Z', false],
    ['tomorrow', false],
  ])('knows whether there is a %s', (date, isThere) => {
    expect(accepts({ startDate: date })).toBe(isThere);
    expect(accepts(withStay({ bookedFrom: date }))).toBe(isThere);
  });

  it.each([
    ['https://hotel.example/a?b=c#d', true],
    ['http://hotel.example', false],
    ['javascript:alert(1)//https://hotel.example', false],
    ['HTTPS://hotel.example', false],
    ['https://', false],
    ['https://hotel.example/a b', false],
    ['https://ada@hotel.example', false],
    ['https://:word@hotel.example', false],
    ['hotel.example', false],
  ])('knows whether a rider can be sent to %s', (website, isSafe) => {
    expect(accepts(withStay({ website }))).toBe(isSafe);
  });

  it.each([
    ['+49 (0) 9371 / 94-88.0', true],
    ['112', true],
    ['12', false],
    ['tel:0123456', false],
    ['0123456;ext=1', false],
    ['call 0123456', false],
    ['0123456 now', false],
  ])('knows whether %s is a number to call', (phone, isNumber) => {
    expect(accepts(withStay({ phone }))).toBe(isNumber);
  });

  it.each([
    ['EUR', true],
    ['eur', false],
    ['EURO', false],
    ['1EUR', false],
    ['€', false],
  ])('knows whether %s is a currency', (currency, isOne) => {
    expect(accepts(withStay({ price: { amount: 96.5, currency } }))).toBe(isOne);
  });
});
