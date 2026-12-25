import { describe, expect, it } from 'vitest';
import { applyOperations, newCollection } from '../src/lib/collections.js';
import { undoDismissal, undoRemoval } from '../src/lib/collectionUndo.js';

const photo = (tourId, imageId) => ({ tourId, imageId });
const text = (tourId) => ({ tourId, title: `title ${tourId}`, text: 'text', quote: 'quote' });
const ALPS = {
  ...newCollection({ id: 'c1', name: 'Alps', tourIds: ['a', 'b', 'c', 'd'] }),
  order: 'own',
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
    const without = changed(full, { kind: 'removeRides', tourIds: removed });
    expect(without).toMatchObject({ tourIds: ['a'], texts: [], highlights: [photo('a', 'i1')] });

    const operations = undoRemoval(full, removed);

    expect(changed(without, ...operations)).toEqual(full);
    expect(applyOperations(without, operations).skipped).toEqual([]);
  });

  it('touches nothing of the other rides, and leaves their cover', () => {
    const before = { ...full, cover: photo('a', 'i1') };

    expect(undoRemoval(before, ['c'])).toEqual([
      { kind: 'addRides', tourIds: ['c'] },
      { kind: 'moveRide', tourId: 'c', beforeId: 'd' },
      { kind: 'star', ...photo('c', 'i3') },
    ]);
  });

  it('adds none that was not in the collection', () => {
    expect(undoRemoval(ALPS, ['x', 'd'])).toEqual([
      { kind: 'addRides', tourIds: ['d'] },
      { kind: 'moveRide', tourId: 'd', beforeId: '' },
    ]);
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
