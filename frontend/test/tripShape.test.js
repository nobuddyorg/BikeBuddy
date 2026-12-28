import { describe, it, expect } from 'vitest';

import { areLines, isTripShape } from '../src/lib/tripShape.js';
import { IDS, idAt, smallTrip } from './smallTrip.js';
import { TRIP_HELPERS } from './trips.js';

const long = (length) => 'x'.repeat(length);
const without = (item, field) =>
  Object.fromEntries(Object.entries(item).filter(([held]) => held !== field));

const PLACE = { name: 'Metz', lat: 49.12, lon: 6.177 };
const [RIDE, REST] = smallTrip().days;
const [HOTEL] = smallTrip().stays;
const withDay = (changes) => smallTrip({ days: [{ ...RIDE, ...changes }] });
const withStop = (changes) => withDay({ stops: [{ ...RIDE.stops[0], ...changes }] });
const withEnd = (end) => withDay({ end });
const withStay = (changes) => smallTrip({ stays: [{ ...HOTEL, ...changes }] });
const withIdea = (changes) =>
  smallTrip({ ideas: [{ id: idAt(30), name: 'Castle', note: '', ...changes }] });
const withDefaults = (changes) => smallTrip({ defaults: { ...smallTrip().defaults, ...changes } });

/** For each: how it is put into a trip, the field, what it takes and what it refuses. */
const FIELDS = [
  [smallTrip, 'kind', ['trip'], ['collection', undefined]],
  [smallTrip, 'name', ['x', long(200)], ['', ' ', long(201), 5]],
  [smallTrip, 'description', ['', long(2000)], [long(2001), null]],
  [smallTrip, 'startDate', ['2027-06-04'], ['2027-06-31', '']],
  [smallTrip, 'start', [{ ...PLACE, name: '' }], [{}, { lat: 1, lon: 1 }, 'Metz', null]],
  [smallTrip, 'calendarSequence', [0, 9], [-1, 1.5, '1', 2 ** 53]],
  [smallTrip, 'days', [[REST]], [[], {}, [null], undefined]],
  [smallTrip, 'defaults', [], [null, {}]],
  [withDefaults, 'departMinute', [0, 1439], [-1, 1440, 1.5]],
  [withDefaults, 'breakMinutes', [0, 120], [-1, 121, 0.5]],
  [withDefaults, 'motorwayKm', [0, 0.5, 100], [-1, 100.1, NaN, '5']],
  [withDefaults, 'curvy', [true, false], [0, null]],
  [withDefaults, 'avoidTolls', [true, false], ['no', null]],
  [withDefaults, 'avoidFerries', [true, false], [1, null]],
  [withDefaults, 'longDayHours', [1, 7.5, 24], [0.9, 24.1]],
  [withDefaults, 'fuelRangeKm', [50, 1000], [49, 1001, 200.5, null]],
  [smallTrip, 'list', [[]], [undefined, null, {}, [null]]],
  [smallTrip, 'costs', [{ lines: [] }], [undefined, null, [], {}]],
  [smallTrip, 'papers', [[]], [undefined, null, {}, [null]]],
  [withDay, 'id', ['a', long(36)], ['', long(37), 5]],
  [withDay, 'title', ['', long(200)], [long(201), null]],
  [withDay, 'note', ['', long(2000)], [long(2001)]],
  [withDay, 'departMinute', [0, 1439], [-1, 1440]],
  [withDay, 'breakMinutes', [0, 120], [121]],
  [withDay, 'motorwayKm', [0, 100], [101]],
  [withDay, 'motorwayAt', ['start', 'end', 'both'], ['never', '']],
  [withDay, 'curvy', [true, false], ['yes']],
  [withDay, 'avoidTolls', [true, false], ['no', null]],
  [withDay, 'avoidFerries', [true, false], [1, null]],
  [withDay, 'transfer', [true], [false, 1]],
  [withDay, 'optional', [true], [false]],
  [withDay, 'skipped', [true], [false]],
  [withDay, 'avoid', [[{ lat: 1, lon: 1 }]], [[], [PLACE], Array(6).fill({ lat: 1, lon: 1 })]],
  [
    withDay,
    'planB',
    [{ stops: [] }, { stops: [], curvy: true, motorwayKm: 5 }],
    [{}, { stops: [], note: '' }],
  ],
  [withDay, 'stops', [[]], [undefined, [PLACE], [null]]],
  [withStop, 'name', ['', long(200)], [long(201), undefined]],
  [withStop, 'lat', [-90, 90], [-90.1, 90.1, '1', null]],
  [withStop, 'lon', [-180, 180], [-180.1, 180.1]],
  [withStop, 'visitMinutes', [0, 1440], [-1, 1441, 1.5]],
  [withStop, 'through', [true], [false]],
  [withStop, 'filledUp', [true], [false]],
  [withStop, 'countryCode', ['FR'], ['fr', 'FRA', '', 5]],
  [
    withStop,
    'regionCodes',
    [['FR-68'], ['ES-M', 'IT-BZ', 'AT-7', 'GB-ENG', 'CH-NE', 'DE-BW']],
    [
      [],
      'FR-68',
      ['FR-68', 'FR-68'],
      ['68'],
      ['FR-1234'],
      ['XFR-68'],
      ['FR-'],
      [68],
      'ABCDEFG'.split('').map((letter) => `ES-${letter}`),
    ],
  ],
  [withStay, 'name', ['', long(200)], [long(201)]],
  [withStay, 'address', ['', long(200)], [long(201), undefined]],
  [withStay, 'lat', [90], [91, undefined]],
  [withStay, 'note', ['', long(2000)], [long(2001), undefined]],
  [withStay, 'status', ['idea', 'booked', 'toCancel', 'cancelled'], ['paid', undefined]],
  [withStay, 'bookedFrom', ['2027-06-04'], ['June']],
  [withStay, 'bookedNights', [1, 42], [0, 43, 1.5]],
  [
    withStay,
    'phone',
    ['+49 (0) 0/0-0.0', '123', '1'.repeat(30)],
    ['12', '1'.repeat(31), '12a4', 12345, '123;ext=1'],
  ],
  [
    withStay,
    'website',
    ['https://a.example/'],
    ['http://a.example/', 5, 'javascript:alert(1)', 'https://u@a.example/', ['https://a.example/']],
  ],
  [withStay, 'checkInFromMinute', [0, 1439], [1440]],
  [withStay, 'checkInUntilMinute', [0, 1439], [1440]],
  [withStay, 'checkOutUntilMinute', [0, 1439], [1440]],
  [
    withStay,
    'price',
    [
      { amount: 0, currency: 'EUR' },
      { amount: 1_000_000, currency: 'CHF' },
    ],
    [
      { amount: -1, currency: 'EUR' },
      { amount: 1_000_001, currency: 'EUR' },
      { amount: 1, currency: 'euro' },
      { amount: 1, currency: 'EURO' },
      { amount: 1, currency: 'XEUR' },
      { amount: 1, currency: ['EUR'] },
      { amount: 1 },
    ],
  ],
  [withStay, 'wakeUpAt', [PLACE], [{ lat: 1, lon: 1 }]],
  [withIdea, 'name', ['x', long(200)], ['', long(201)]],
  [withIdea, 'note', ['', long(2000)], [long(2001), undefined]],
];

describe('isTripShape', () => {
  it('takes a trip as the API answers it', () => {
    expect(isTripShape(smallTrip())).toBe(true);
    expect(isTripShape(without(smallTrip(), 'startDate'))).toBe(true);
  });

  it.each(
    FIELDS.map(([put, field, ...values]) => [`${put.name} ${field}`, { put, field, values }]),
  )('checks %s', (_, { put, field, values: [taken, refused] }) => {
    for (const value of taken)
      expect([value, isTripShape(put({ [field]: value }))]).toEqual([value, true]);
    for (const value of refused)
      expect([value, isTripShape(put({ [field]: value }))]).toEqual([value, false]);
  });

  it('checks where a day ends', () => {
    const ends = [
      { kind: 'start' },
      { kind: 'open' },
      { kind: 'place', ...PLACE },
      { kind: 'stay', stayId: IDS.HOTEL },
    ];
    for (const end of ends) expect(isTripShape(withEnd(end))).toBe(true);
    const others = [
      { kind: 'start', name: 'Home' },
      { kind: 'open', stayId: IDS.HOTEL },
      { kind: 'place', name: 'Metz' },
      { kind: 'stay' },
      { kind: 'tent' },
      { ...PLACE, kind: '' },
      {},
      null,
      undefined,
    ];
    for (const end of others) expect([end, isTripShape(withEnd(end))]).toEqual([end, false]);
  });

  it.each([null, undefined, 5, 'trip', [], () => {}])('refuses %s', (value) => {
    expect(isTripShape(value)).toBe(false);
  });

  it('refuses a field nobody knows, at every level', () => {
    const unknown = JSON.parse('{"__proto__":{"a":1}}');
    for (const extra of [{ homes: [] }, { userId: 'u1' }, { constructor: 1 }, unknown]) {
      const trips = [
        { ...smallTrip(), ...extra },
        withDefaults(extra),
        withDay(extra),
        withStop(extra),
        withStay(extra),
        withIdea(extra),
        withEnd({ kind: 'open', ...extra }),
      ];
      for (const trip of trips) expect(isTripShape(trip)).toBe(false);
    }
  });

  it('refuses a trip in which a field is missing', () => {
    for (const field of Object.keys(without(smallTrip(), 'startDate'))) {
      expect([field, isTripShape(without(smallTrip(), field))]).toEqual([field, false]);
    }
  });

  it('holds as many parts as a trip may', () => {
    const many = (count, item) =>
      Array.from({ length: count }, (_, index) => ({ ...item, id: idAt(100 + index) }));
    const stay = without(HOTEL, 'alternativeTo');
    const [idea] = smallTrip().ideas;
    const trips = (extra) => [
      smallTrip({ days: many(42 + extra, REST) }),
      withDay({ stops: many(8 + extra, PLACE) }),
      smallTrip({ stays: [HOTEL, ...many(59 + extra, stay)] }),
      smallTrip({ ideas: many(60 + extra, idea) }),
      withDay({ avoid: Array(5 + extra).fill({ lat: 1, lon: 1 }) }),
    ];
    for (const trip of trips(0)) expect(isTripShape(trip)).toBe(true);
    for (const trip of trips(1)) expect(isTripShape(trip)).toBe(false);
  });

  it('refuses an id that is used twice', () => {
    const id = RIDE.id;
    const trips = [
      smallTrip({ days: [RIDE, { ...REST, id }] }),
      withStop({ id }),
      withDay({ planB: { stops: [{ ...PLACE, id }] } }),
      smallTrip({ days: [RIDE], stays: [HOTEL, { ...HOTEL, id }] }),
      withIdea({ id }),
      smallTrip({ list: [{ id, text: 'Oil', group: '' }] }),
      smallTrip({ costs: { lines: [{ id, name: '' }] } }),
      smallTrip({ papers: [{ id, name: 'Ticket', url: 'https://a.example' }] }),
    ];
    for (const trip of trips) expect(isTripShape(trip)).toBe(false);
  });

  it('takes the list, costs and papers with every field they have', () => {
    expect(isTripShape(smallTrip(TRIP_HELPERS))).toBe(true);
  });

  it('knows where every place is, but not in what country an idea is', () => {
    const area = { countryCode: 'FR', regionCodes: ['FR-57'] };
    const place = { ...PLACE, ...area };

    expect(isTripShape(smallTrip({ start: place }))).toBe(true);
    expect(isTripShape(withEnd({ kind: 'place', ...place }))).toBe(true);
    expect(isTripShape(withStay({ ...area, wakeUpAt: place }))).toBe(true);
    expect(isTripShape(withIdea(area))).toBe(false);
  });

  it('refuses a stay that is not there, or that is its own alternative', () => {
    expect(isTripShape(withEnd({ kind: 'stay', stayId: idAt(99) }))).toBe(false);
    expect(isTripShape(withStay({ alternativeTo: idAt(99) }))).toBe(false);
    expect(isTripShape(withStay({ alternativeTo: IDS.HOTEL }))).toBe(false);
  });

  it('looks at every part, not only at one', () => {
    const [idea] = smallTrip().ideas;
    const line = { ...REST, lineId: IDS.LINE };
    const trips = [
      smallTrip({ days: [REST, { ...RIDE, end: { kind: 'stay', stayId: idAt(99) } }] }),
      smallTrip({ ideas: [idea, { id: idAt(30), name: 'x', note: '', lat: 1 }] }),
      smallTrip({ days: [RIDE, { ...line, curvy: true }] }),
    ];
    for (const trip of trips) expect(isTripShape(trip)).toBe(false);
  });

  it('refuses half a booking and half a position', () => {
    expect(isTripShape(smallTrip({ stays: [without(HOTEL, 'bookedNights')] }))).toBe(false);
    expect(isTripShape(smallTrip({ stays: [without(HOTEL, 'bookedFrom')] }))).toBe(false);
    expect(isTripShape(withIdea({ lat: 1 }))).toBe(false);
    expect(isTripShape(withIdea({ lon: 1 }))).toBe(false);
    expect(isTripShape(withIdea({ lat: 1, lon: 1 }))).toBe(true);
    expect(isTripShape(withIdea({ lat: 91, lon: 1 }))).toBe(false);
  });

  it('refuses a kept line on another road', () => {
    const line = without({ ...REST, lineId: IDS.LINE }, 'planB');
    const lined = (changes) => smallTrip({ days: [{ ...line, ...changes }] });
    expect(isTripShape(lined({ departMinute: 1, note: 'x', optional: true }))).toBe(true);
    const others = [
      { stops: RIDE.stops },
      { transfer: true },
      { curvy: false },
      { motorwayKm: 0 },
      { motorwayAt: 'end' },
      { avoid: RIDE.avoid },
      { avoidTolls: false },
      { avoidFerries: true },
    ];
    for (const other of others) expect([other, isTripShape(lined(other))]).toEqual([other, false]);
  });

  it('holds 100,000 characters of the rider’s text', () => {
    const day = { title: '', note: long(2000), stops: [], end: { kind: 'open' } };
    const parts = (count, part) =>
      Array.from({ length: count }, (_, index) => ({
        ...part,
        id: idAt(index + part.note.length),
      }));
    // 42 days of 2,000, 8 ideas of 1,900 with their names, and the name of the trip.
    const [first, second, third, fourth, ...others] = parts(42, day);
    // What the rider did not write does not count.
    const days = [
      { ...first, end: { kind: 'stay', stayId: IDS.HOTEL } },
      { ...second, lineId: IDS.LINE },
      { ...third, motorwayAt: 'both' },
      {
        ...fourth,
        stops: [{ ...PLACE, id: idAt(90), name: '', countryCode: 'FR', regionCodes: ['FR-57'] }],
      },
      ...others,
    ];
    const { phone, website, wakeUpAt, ...hotel } = HOTEL;
    expect([phone, website, wakeUpAt]).not.toContain(undefined);
    const stay = { ...hotel, name: '', address: '', note: '' };
    const stays = [stay, { ...stay, id: IDS.OTHER_HOTEL, alternativeTo: IDS.HOTEL }];
    const trip = (description) =>
      smallTrip({
        name: 'x',
        description,
        start: { ...PLACE, name: '' },
        days,
        stays,
        ideas: parts(8, { name: 'x', note: long(1900) }),
      });
    const left = 100_000 - (42 * 2000 + 8 * 1901 + 1);
    expect(isTripShape(trip(long(left)))).toBe(true);
    expect(isTripShape(trip(long(left + 1)))).toBe(false);
    const list = [{ id: idAt(91), text: 'Oil', group: '' }];
    expect(isTripShape({ ...trip(long(left - 3)), list })).toBe(true);
    expect(isTripShape({ ...trip(long(left - 2)), list })).toBe(false);
  });
});

describe('areLines', () => {
  const line = (changes) => ({
    lineId: IDS.LINE,
    points: [
      [1, 2],
      [3, 4],
    ],
    heights: [],
    ...changes,
  });

  it('takes lines as the API stores them', () => {
    expect(areLines([])).toBe(true);
    expect(areLines([line(), line({ heights: [-500, 9000] })])).toBe(true);
    expect(areLines([line({ points: Array(5000).fill([90, 180]) })])).toBe(true);
    expect(areLines(Array(42).fill(line()))).toBe(true);
  });

  it.each([
    ['no list', {}],
    ['nothing', undefined],
    ['too many', Array(43).fill(line())],
    ['a single point', [line({ points: [[1, 2]] })]],
    ['too many points', [line({ points: Array(5001).fill([1, 2]) })]],
    ['half a point', [line({ points: [[1, 2], [3]] })]],
    [
      'a point with a height',
      [
        line({
          points: [
            [1, 2],
            [3, 4, 5],
          ],
        }),
      ],
    ],
    ['a point as a text', [line({ points: [[1, 2], '34'] })]],
    [
      'a point nowhere on earth',
      [
        line({
          points: [
            [1, 2],
            [91, 4],
          ],
        }),
      ],
    ],
    [
      'a point far east',
      [
        line({
          points: [
            [1, 2],
            [3, 181],
          ],
        }),
      ],
    ],
    ['a height missing', [line({ heights: [1] })]],
    ['half a metre', [line({ heights: [1, 1.5] })]],
    ['a height under the sea', [line({ heights: [1, -501] })]],
    ['a height in space', [line({ heights: [1, 9001] })]],
    ['no id', [line({ lineId: '' })]],
    ['a field nobody knows', [line({ name: '' })]],
  ])('refuses %s', (_, lines) => {
    expect(areLines(lines)).toBe(false);
  });
});
