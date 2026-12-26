import { describe, expect, it } from 'vitest';
import {
  MAX_COLLECTION_ITEMS,
  collectionItems,
  countedItems,
  itemIdsOf,
  outlinedPlan,
} from '../src/lib/collectionItems.js';
import { newCollection } from '../src/lib/collections.js';

const TOURS = [
  { id: 'a', name: 'last', createdAt: '2026-06-03T08:00:00Z' },
  { id: 'b', name: 'first', createdAt: '2026-06-01T08:00:00Z' },
  { id: 'c', name: 'middle', createdAt: '2026-06-02T08:00:00Z' },
  { id: 'x', name: 'elsewhere', createdAt: '2026-06-02T08:00:00Z' },
];
const PLANS = [
  { id: 'q', name: 'Stelvio' },
  { id: 'p', name: 'Gavia' },
  { id: 'y', name: 'elsewhere' },
];
const collection = (changes = {}) => ({
  ...newCollection({
    id: 'c1',
    name: 'Alps',
    tourIds: ['a', 'b', 'c'],
    planIds: ['q', 'p'],
  }),
  ...changes,
});
const itemsOf = (changes, { tours = TOURS, plans = PLANS } = {}) =>
  collectionItems({ collection: collection(changes), tours, plans });
const namesOf = (...shown) => itemsOf(...shown).map(({ name }) => name);

describe('itemIdsOf', () => {
  it('is the order of the rider, then the rides and the planned routes it does not name', () => {
    expect(itemIdsOf({ tourIds: ['a', 'b'], planIds: ['p'] })).toEqual(['a', 'b', 'p']);
    expect(
      itemIdsOf({
        tourIds: ['a', 'b'],
        planIds: ['p'],
        itemOrder: ['p', 'x', 'b'],
      }),
    ).toEqual(['p', 'b', 'a']);
  });
});

describe('collectionItems', () => {
  it('has the rides as they were ridden, then the planned routes by name', () => {
    const order = { itemOrder: ['q', 'a', 'p', 'b', 'c'] };
    expect(namesOf(order)).toEqual(['first', 'middle', 'last', 'Gavia', 'Stelvio']);
  });

  it('has them in the order of the rider, also where it names not all of them', () => {
    const own = { order: 'own' };
    expect(namesOf(own)).toEqual(['last', 'first', 'middle', 'Stelvio', 'Gavia']);
    expect(namesOf({ ...own, itemOrder: ['q', 'c', 'a'] })).toEqual([
      'Stelvio',
      'middle',
      'last',
      'first',
      'Gavia',
    ]);
  });

  it('numbers them, each with a line that differs from its neighbour’s', () => {
    expect(itemsOf({ tourIds: ['b'], planIds: ['p'] })).toEqual([
      {
        id: 'b',
        name: 'first',
        tour: TOURS[1],
        number: 1,
        colour: '#1d4ed8',
        dashed: false,
      },
      {
        id: 'p',
        name: 'Gavia',
        plan: PLANS[1],
        number: 2,
        colour: '#a84f08',
        dashed: false,
      },
    ]);
  });

  it('leaves out what is deleted, without a gap in the numbers', () => {
    const left = { tours: TOURS.slice(1), plans: PLANS.slice(1) };
    expect(itemsOf({ order: 'own' }, left).map(({ id, number }) => [id, number])).toEqual([
      ['b', 1],
      ['c', 2],
      ['p', 3],
    ]);
  });

  it('never gives neighbours one colour, up to the largest collection', () => {
    const tours = Array.from({ length: MAX_COLLECTION_ITEMS }, (_, index) => ({
      id: `t${index}`,
      name: '',
      createdAt: '2026-06-01T08:00:00Z',
    }));
    const items = itemsOf({ tourIds: tours.map(({ id }) => id), planIds: [] }, { tours });

    expect(items).toHaveLength(200);
    for (const [index, { colour }] of items.slice(1).entries()) {
      expect(colour).not.toBe(items[index].colour);
    }
  });
});

describe('countedItems', () => {
  it('has only rides as ridden, each with the length that is known', () => {
    expect(
      countedItems([
        { tour: { distance: 100 } },
        { tour: { distance: null } },
        { plan: { distanceKm: 80 } },
        { plan: {} },
      ]),
    ).toEqual([
      { isRidden: true, km: 100 },
      { isRidden: true, km: undefined },
      { isRidden: false, km: 80 },
      { isRidden: false, km: undefined },
    ]);
  });
});

describe('outlinedPlan', () => {
  it('has the length and the line of a planned route where a tour has them', () => {
    const outline = [
      [48, 8],
      [49, 9],
    ];
    expect(outlinedPlan({ id: 'p', name: 'Gavia', distanceKm: 80, outline })).toEqual({
      id: 'p',
      name: 'Gavia',
      distance: 80,
      heatmapData: outline,
    });
  });
});
