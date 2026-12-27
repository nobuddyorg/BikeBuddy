import { describe, expect, it } from 'vitest';
import { CARD_ORDERS, collectionCards, lengthOf, ridden, sortedCards } from '../src/lib/ridden.js';

const TODAY = '2026-07-10';
const TOURS = [
  { id: 'a', distance: 100 },
  { id: 'b', distance: 50.5 },
  { id: 'c', distance: null },
];
const PLANS = [{ id: 'p', distanceKm: 80 }, { id: 'q' }];
const collection = (changes = {}) => ({
  id: 'c1',
  kind: 'collection',
  name: 'Alps',
  updatedAt: '2026-06-01T00:00:00.000Z',
  tourIds: ['a', 'b'],
  planIds: ['p'],
  ...changes,
});
const trip = (changes = {}) => ({
  id: 't1',
  kind: 'trip',
  name: 'Vosges',
  updatedAt: '2026-06-02T00:00:00.000Z',
  tourIds: [],
  startDate: '2026-08-01',
  dayCount: 4,
  ridesByDay: [[], [], []],
  distanceKm: 640.4,
  ...changes,
});
const cardOf = (summary) =>
  collectionCards([summary], { tours: TOURS, plans: PLANS, today: TODAY })[0];

describe('ridden', () => {
  const items = (...marks) => marks.map((isRidden) => ({ isRidden }));

  it.each([
    ['empty', [], 0],
    ['planned', [false, false], 0],
    ['partly', [true, false, true], 2],
    ['ridden', [true, true], 2],
  ])('is %s', (state, marks, count) => {
    expect(ridden(items(...marks))).toEqual({
      state,
      ridden: count,
      total: marks.length,
    });
  });
});

describe('lengthOf', () => {
  it('adds up what is ridden, and all of it, as far as it is known', () => {
    const items = [
      { isRidden: true, km: 100 },
      { isRidden: false, km: 50 },
      { isRidden: true, km: 20 },
      { isRidden: false },
    ];
    expect(lengthOf(items)).toEqual({ riddenKm: 120, km: 170 });
    expect(lengthOf([])).toEqual({ riddenKm: 0, km: 0 });
  });
});

describe('the card of a collection', () => {
  it('counts its rides and planned routes, and how far they are', () => {
    expect(cardOf(collection())).toEqual({
      ...collection(),
      progress: { state: 'partly', ridden: 2, total: 3 },
      count: 3,
      riddenKm: 150.5,
      km: 230.5,
      time: '',
    });
  });

  it('counts nothing that was deleted since, and takes no unknown length for one', () => {
    const card = cardOf(collection({ tourIds: ['c', 'gone'], planIds: ['q', 'gone'] }));
    expect(card).toMatchObject({ count: 2, km: 0, riddenKm: 0 });
    expect(card.progress).toEqual({ state: 'partly', ridden: 1, total: 2 });
  });

  it.each([
    ['tours', { tours: ['a', 'b'].map((id) => ({ id, isUnknown: true })), plans: PLANS }],
    ['plans', { tours: TOURS, plans: [{ id: 'p', isUnknown: true }] }],
  ])('says nothing of the length while the list of %s is missing', (_list, account) => {
    const [card] = collectionCards([collection()], { ...account, today: TODAY });
    expect(card.progress).toEqual({ state: 'partly', ridden: 2, total: 3 });
    expect(card.riddenKm).toBe(0);
    expect(card).not.toHaveProperty('km');
  });

  it('is that of rides alone where no planned route was ever held', () => {
    expect(cardOf(collection({ planIds: undefined })).progress.state).toBe('ridden');
  });
});

describe('the card of a trip', () => {
  it('counts its days, and as ridden those with a ride that is still there', () => {
    const card = cardOf(trip({ tourIds: ['a', 'gone'], ridesByDay: [['a'], [], ['gone']] }));
    expect(card).toMatchObject({ count: 4, km: 640.4, riddenKm: 100 });
    expect(card.progress).toEqual({ state: 'partly', ridden: 1, total: 3 });
  });

  it('has no length while one is unknown', () => {
    expect(cardOf(trip({ distanceKm: undefined }))).not.toHaveProperty('km');
    expect(cardOf(trip({ tourIds: ['c'], ridesByDay: [['c']] })).riddenKm).toBe(0);
  });

  it('is empty where nothing is said of its days', () => {
    const card = cardOf(trip({ dayCount: undefined, ridesByDay: undefined }));
    expect(card).toMatchObject({ count: 0, progress: { state: 'empty' } });
  });

  it.each([
    ['ahead', '2026-07-11'],
    ['now', '2026-07-10'],
    ['now', '2026-07-07'],
    ['over', '2026-07-06'],
    ['', undefined],
  ])('is "%s" for one of four days from %s on', (time, startDate) => {
    expect(cardOf(trip({ startDate })).time).toBe(time);
  });

  it('takes one without days for a day', () => {
    expect(cardOf(trip({ startDate: TODAY, dayCount: undefined })).time).toBe('now');
  });

  it('knows the number of today while the trip runs, and only then', () => {
    expect(cardOf(trip({ startDate: '2026-07-10' })).dayNumber).toBe(1);
    expect(cardOf(trip({ startDate: '2026-07-07' })).dayNumber).toBe(4);
    for (const startDate of ['2026-07-11', '2026-07-06', undefined]) {
      expect(cardOf(trip({ startDate }))).not.toHaveProperty('dayNumber');
    }
  });
});

describe('sortedCards', () => {
  const CARDS = [
    collection({
      id: 'ridden',
      name: 'Öland',
      updatedAt: '2026-06-09',
      planIds: [],
    }),
    collection({ id: 'partly', name: 'Zillertal', updatedAt: '2026-06-01' }),
    trip({
      id: 'later',
      name: 'Norway',
      startDate: '2026-09-01',
      updatedAt: '2026-06-08',
    }),
    collection({
      id: 'planned',
      name: 'Andorra',
      updatedAt: '2026-06-10',
      tourIds: [],
    }),
    trip({
      id: 'soon',
      name: 'Corsica',
      startDate: '2026-08-01',
      updatedAt: '2026-06-02',
    }),
    trip({
      id: 'too',
      name: 'Crete',
      startDate: '2026-08-01',
      updatedAt: '2026-06-03',
    }),
    trip({
      id: 'now',
      name: 'Vosges',
      startDate: '2026-07-09',
      updatedAt: '2026-05-01',
    }),
    collection({ id: 'half', name: 'Bavaria', updatedAt: '2026-06-05' }),
    trip({
      id: 'undated',
      name: 'Someday',
      startDate: undefined,
      updatedAt: '2026-06-11',
    }),
    trip({
      id: 'over',
      name: 'Zadar',
      startDate: '2026-04-01',
      updatedAt: '2026-05-30',
    }),
  ];
  const cards = collectionCards(CARDS, {
    tours: TOURS,
    plans: PLANS,
    today: TODAY,
  });
  const idsBy = (order) => sortedCards(cards, { order, locale: 'de' }).map(({ id }) => id);

  it('has the trip that runs first, then those ahead by date, what is partly ridden, and the rest', () => {
    const usual = [
      'now',
      'too',
      'soon',
      'later',
      'half',
      'partly',
      'undated',
      'planned',
      'ridden',
      'over',
    ];
    expect(idsBy('state')).toEqual(usual);
    expect(idsBy('unknown')).toEqual(usual);
  });

  it('sorts by the last change', () => {
    expect(idsBy('changed').slice(0, 4)).toEqual(['undated', 'planned', 'ridden', 'later']);
  });

  it('sorts by name as the language does', () => {
    expect(idsBy('name')).toEqual([
      'planned',
      'half',
      'soon',
      'too',
      'later',
      'ridden',
      'undated',
      'now',
      'over',
      'partly',
    ]);
  });

  it('offers these three', () => {
    expect(CARD_ORDERS).toEqual(['state', 'changed', 'name']);
  });
});
