import { describe, expect, it } from 'vitest';
import { applyOperations, newCollection } from '../src/lib/collections.js';
import { undoDismissal, undoRemoval, undoRiddenPlan } from '../src/lib/collectionUndo.js';

const photo = (tourId, imageId) => ({ tourId, imageId });
const text = (tourId) => ({
  tourId,
  title: `title ${tourId}`,
  text: 'text',
  quote: 'quote',
});
const ALPS = {
  ...newCollection({ id: 'c1', name: 'Alps', tourIds: ['a', 'b', 'c', 'd'] }),
  order: 'own',
  itemOrder: ['a', 'b', 'c', 'd'],
};
const changed = (collection, ...operations) => applyOperations(collection, operations).document;

describe('undoRemoval', () => {
  const full = {
    ...ALPS,
    highlights: [photo('a', 'i1'), photo('b', 'i2'), photo('c', 'i3')],
    cover: photo('b', 'i2'),
    texts: [text('b'), text('d')],
  };

  it('brings rides back to their places, with their photos and texts', () => {
    const removed = ['d', 'b', 'c'];
    const without = changed(full, { kind: 'remove', itemIds: removed });
    expect(without).toMatchObject({
      tourIds: ['a'],
      texts: [],
      highlights: [photo('a', 'i1')],
    });

    const operations = undoRemoval(full, removed);

    expect(changed(without, ...operations)).toEqual(full);
    expect(applyOperations(without, operations).skipped).toEqual([]);
  });

  it('touches nothing of the other rides, and leaves their cover', () => {
    const before = { ...full, cover: photo('a', 'i1') };

    expect(undoRemoval(before, ['c'])).toEqual([
      { kind: 'add', tourIds: ['c'], planIds: [] },
      { kind: 'moveItem', itemId: 'c', beforeId: 'd' },
      { kind: 'star', ...photo('c', 'i3') },
    ]);
  });

  it('adds none that was not in the collection', () => {
    expect(undoRemoval(ALPS, ['x', 'd'])).toEqual([
      { kind: 'add', tourIds: ['d'], planIds: [] },
      { kind: 'moveItem', itemId: 'd', beforeId: '' },
    ]);
  });

  it('brings planned routes back between the rides', () => {
    const mixed = {
      ...ALPS,
      planIds: ['p', 'q'],
      itemOrder: ['a', 'p', 'b', 'q', 'c', 'd'],
    };
    const removed = ['q', 'p', 'b'];
    const without = changed(mixed, { kind: 'remove', itemIds: removed });
    expect(without).toMatchObject({ tourIds: ['a', 'c', 'd'], planIds: [] });

    expect(changed(without, ...undoRemoval(mixed, removed))).toEqual(mixed);
  });
});

describe('undoRiddenPlan', () => {
  const mixed = {
    ...ALPS,
    planIds: ['p', 'q'],
    itemOrder: ['a', 'p', 'b', 'q', 'c', 'd'],
  };

  it.each([
    ['a ride that was not in the collection', 'x', ['a', 'x', 'b', 'q', 'c', 'd']],
    ['one that was in it already', 'c', ['a', 'c', 'b', 'q', 'd']],
  ])('puts the plan back in the place of %s', (_ride, tourId, itemOrder) => {
    const pair = { planId: 'p', tourId };
    const without = changed(mixed, { kind: 'ridePlan', ...pair });
    expect(without).toMatchObject({ planIds: ['q'], itemOrder });

    const operations = undoRiddenPlan(mixed, pair);

    expect(changed(without, ...operations)).toEqual(mixed);
    expect(applyOperations(without, operations).skipped).toEqual([]);
  });
});

describe('undoDismissal', () => {
  const it1 = photo('a', 'i1');
  const dismiss = { kind: 'dismiss', ...it1 };

  it('makes a photo a suggestion again', () => {
    expect(changed(changed(ALPS, dismiss), ...undoDismissal(ALPS, it1))).toEqual(ALPS);
  });

  it('gives it back its star and the cover, and touches no other photo', () => {
    const before = {
      ...ALPS,
      highlights: [photo('a', 'i2'), photo('b', 'i1'), it1],
      cover: it1,
    };

    expect(changed(changed(before, dismiss), ...undoDismissal(before, it1))).toEqual(before);
    const cover = photo('b', 'i1');
    expect(undoDismissal({ ...before, cover }, it1)).not.toContainEqual({
      kind: 'chooseCover',
      ...cover,
    });
  });
});
