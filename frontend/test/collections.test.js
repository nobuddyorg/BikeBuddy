import { describe, it, expect } from 'vitest';
import {
  MAX_HIGHLIGHTS,
  applyOperations,
  collectionBody,
  collectionTotals,
  newCollection,
} from '../src/lib/collections.js';
import { MAX_COLLECTION_ITEMS } from '../src/lib/collectionItems.js';

const collection = (changes = {}) => ({
  ...newCollection({ id: 'c1', name: 'Alps 2026', tourIds: ['a', 'b', 'c'] }),
  revision: 3,
  ...changes,
});
const photo = (tourId, imageId) => ({ tourId, imageId });

/** The one operation, applied where it must be possible, and twice, which must change nothing more. */
function after(operation, before = {}) {
  const { document, skipped } = applyOperations(collection(before), [operation]);
  expect(skipped).toEqual([]);
  if (operation.kind !== 'moveItem') {
    expect(applyOperations(document, [operation])).toEqual({
      document,
      skipped: [],
    });
  }
  return document;
}
/** The same where it must not be possible. */
function expectSkipped(operation, before = {}) {
  const unchanged = collection(before);
  const { document, skipped } = applyOperations(unchanged, [operation]);
  expect(skipped).toEqual([operation]);
  expect(document).toBe(unchanged);
}

describe('a new collection', () => {
  it('holds its rides by date, and nothing else yet', () => {
    expect(newCollection({ id: 'c1', name: 'Alps', tourIds: ['a'] })).toEqual({
      id: 'c1',
      kind: 'collection',
      name: 'Alps',
      description: '',
      order: 'date',
      tourIds: ['a'],
      planIds: [],
      highlights: [],
      dismissedImages: [],
      texts: [],
    });
  });

  it('may start with nothing in it', () => {
    expect(newCollection({ id: 'c1', name: 'Alps' })).toMatchObject({ tourIds: [], planIds: [] });
  });

  it('is sent without what the API keeps itself', () => {
    const fields = collection({ name: 'Alps' });
    delete fields.id;
    delete fields.revision;
    const stored = { ...fields, id: 'c1', revision: 3, createdAt: '2026', updatedAt: '2026' };

    expect(collectionBody(stored)).toEqual(fields);
    expect('cover' in collectionBody(stored)).toBe(false);
    const cover = photo('a', 'i1');
    expect(collectionBody({ ...stored, cover })).toEqual({ ...fields, cover });
    expect('itemOrder' in collectionBody(stored)).toBe(false);
    const planned = { planIds: ['p'], itemOrder: ['p', 'a', 'b', 'c'] };
    expect(collectionBody({ ...stored, ...planned })).toEqual({
      ...fields,
      ...planned,
    });
  });
});

describe('collectionTotals', () => {
  it('adds up the rides, and finds the highest point and the dates', () => {
    const tours = [
      {
        createdAt: '2026-06-02T08:00:00Z',
        distance: 100,
        elevationGain: 900,
        maxElevation: 1100,
        movingSeconds: 3600,
      },
      {
        createdAt: '2026-06-05T08:00:00Z',
        distance: 50.5,
        elevationGain: 100,
        maxElevation: 700,
        movingSeconds: 1800,
      },
      { createdAt: '2026-06-01T08:00:00Z', distance: 0 },
    ];
    expect(collectionTotals(tours)).toEqual({
      count: 3,
      distance: 150.5,
      elevationGain: 1000,
      movingSeconds: 5400,
      maxElevation: 1100,
      from: '2026-06-01T08:00:00Z',
      to: '2026-06-05T08:00:00Z',
    });
  });

  it('does not take what no ride knows for zero', () => {
    const tour = { createdAt: '2026-06-02T08:00:00Z', distance: 100, elevationGain: null };
    const totals = collectionTotals([tour]);
    expect(totals.distance).toBe(100);
    expect(totals.elevationGain).toBeUndefined();
    expect(totals.maxElevation).toBeUndefined();
    expect(collectionTotals([])).toMatchObject({ count: 0, distance: undefined, from: undefined });
  });
});

describe('applyOperations', () => {
  it('applies one after the other, and answers what was not possible', () => {
    const star = { kind: 'star', tourId: 'gone', imageId: 'i1' };
    const before = collection();
    const { document, skipped } = applyOperations(before, [
      { kind: 'rename', name: 'Dolomites' },
      star,
      { kind: 'add', tourIds: ['d'] },
      { kind: 'star', tourId: 'd', imageId: 'i2' },
    ]);

    expect(document).toEqual(
      collection({
        name: 'Dolomites',
        tourIds: ['a', 'b', 'c', 'd'],
        itemOrder: ['a', 'b', 'c', 'd'],
        highlights: [photo('d', 'i2')],
      }),
    );
    expect(skipped).toEqual([star]);
    expect(before).toEqual(collection());
  });

  it('changes the name, but never to none, and the description', () => {
    expect(after({ kind: 'rename', name: 'Dolomites' }).name).toBe('Dolomites');
    expectSkipped({ kind: 'rename', name: '  ' });
    expect(after({ kind: 'describe', description: '' }, { description: 'x' }).description).toBe('');
  });
});

describe('the archive', () => {
  it('takes a collection in and gives it back, which a save says', () => {
    const archived = after({ kind: 'archive', archived: true });
    const back = after({ kind: 'archive', archived: false }, { archived: true });

    expect(collectionBody(archived).archived).toBe(true);
    expect(collectionBody(back).archived).toBe(false);
    expect(collectionBody(collection())).not.toHaveProperty('archived');
  });
});

describe('the order of a collection', () => {
  it('goes back to the dates, and keeps the rider’s own for later', () => {
    const sorted = after({ kind: 'sortByDate' }, { order: 'own', tourIds: ['c', 'a'] });
    expect(sorted).toEqual(collection({ tourIds: ['c', 'a'] }));
  });

  it('becomes the rider’s own as it is on screen, with what came and went elsewhere', () => {
    const itemIds = ['c', 'p', 'gone', 'a'];
    const sorted = after({ kind: 'sortByHand', itemIds }, { planIds: ['q', 'p'] });
    expect(sorted).toEqual(
      collection({
        order: 'own',
        tourIds: ['c', 'a', 'b'],
        planIds: ['p', 'q'],
        itemOrder: ['c', 'p', 'a', 'b', 'q'],
      }),
    );
  });

  it('moves a ride or a planned route before another, either way, or to the end', () => {
    const move = (itemId, beforeId) =>
      after({ kind: 'moveItem', itemId, beforeId }, { planIds: ['p'] });
    expect(move('c', 'a').tourIds).toEqual(['c', 'a', 'b']);
    expect(move('a', 'c').itemOrder).toEqual(['b', 'a', 'c', 'p']);
    expect(move('a', '').itemOrder).toEqual(['b', 'c', 'p', 'a']);
    expect(move('p', 'b').itemOrder).toEqual(['a', 'p', 'b', 'c']);
  });

  it('cannot move what is gone, before what is gone, or before itself', () => {
    expectSkipped({ kind: 'moveItem', itemId: 'gone', beforeId: 'a' });
    expectSkipped({ kind: 'moveItem', itemId: 'a', beforeId: 'gone' });
    expectSkipped({ kind: 'moveItem', itemId: 'a', beforeId: 'a' });
  });
});

describe('what a collection holds', () => {
  it('is in it once, and what is new goes last', () => {
    const added = after(
      { kind: 'add', tourIds: ['d', 'b', 'd'], planIds: ['q', 'p'] },
      { planIds: ['p'], itemOrder: ['p', 'c', 'b', 'a'] },
    );
    expect(added.itemOrder).toEqual(['p', 'c', 'b', 'a', 'd', 'q']);
    expect(added).toMatchObject({
      tourIds: ['c', 'b', 'a', 'd'],
      planIds: ['p', 'q'],
    });
  });

  it('is at most as much as the API takes, rides and planned routes together', () => {
    const tourIds = Array.from({ length: MAX_COLLECTION_ITEMS - 2 }, (_, index) => `t${index}`);
    const before = { tourIds, planIds: ['p'] };
    expect(after({ kind: 'add', tourIds: ['d'] }, before).itemOrder).toHaveLength(200);
    expect(after({ kind: 'add', planIds: ['p', 'q'] }, before).planIds).toEqual(['p', 'q']);
    expectSkipped({ kind: 'add', tourIds: ['d'], planIds: ['q'] }, before);
  });

  it('loses a planned route like a ride, and nothing else', () => {
    const removed = after(
      { kind: 'remove', itemIds: ['p', 'b'] },
      { planIds: ['p', 'q'], itemOrder: ['p', 'a', 'q', 'b', 'c'] },
    );
    expect(removed).toMatchObject({
      tourIds: ['a', 'c'],
      planIds: ['q'],
      itemOrder: ['a', 'q', 'c'],
    });
  });

  it('has a ride in the place of the planned route it was', () => {
    const before = {
      planIds: ['p', 'q'],
      itemOrder: ['a', 'p', 'b', 'q', 'c'],
    };
    const ride = (tourId) => after({ kind: 'ridePlan', planId: 'p', tourId }, before);
    expect(ride('d')).toMatchObject({
      tourIds: ['a', 'd', 'b', 'c'],
      planIds: ['q'],
      itemOrder: ['a', 'd', 'b', 'q', 'c'],
    });
    expect(ride('c').itemOrder).toEqual(['a', 'c', 'b', 'q']);
    expectSkipped({ kind: 'ridePlan', planId: 'gone', tourId: 'd' }, before);
  });
});

describe('the rides of a collection', () => {
  it('take with them what was chosen and written about them', () => {
    const kept = {
      highlights: [photo('b', 'i2')],
      dismissedImages: ['i9'],
      texts: [{ tourId: 'b', title: 'B', text: '', quote: '' }],
    };
    const removed = after(
      { kind: 'remove', itemIds: ['a', 'c', 'gone'] },
      {
        ...kept,
        highlights: [photo('a', 'i1'), ...kept.highlights],
        texts: [{ tourId: 'c', title: 'C', text: '', quote: '' }, ...kept.texts],
        cover: photo('a', 'i1'),
      },
    );
    expect(removed).toEqual(collection({ ...kept, tourIds: ['b'], itemOrder: ['b'] }));
    expect('cover' in removed).toBe(false);
  });

  it('leave the cover of another ride', () => {
    const cover = photo('b', 'i2');
    expect(after({ kind: 'remove', itemIds: ['a'] }, { cover }).cover).toEqual(cover);
  });
});

describe('the photos of a collection', () => {
  const I1 = { tourId: 'a', imageId: 'i1' };

  it('are starred once, also after they were not wanted', () => {
    const starred = after(
      { kind: 'star', ...I1 },
      {
        highlights: [photo('b', 'i1'), photo('a', 'i2')],
        dismissedImages: ['i0', 'i1'],
      },
    );
    expect(starred.highlights).toEqual([photo('b', 'i1'), photo('a', 'i2'), photo('a', 'i1')]);
    expect(starred.dismissedImages).toEqual(['i0']);
  });

  it('are starred up to the API’s limit', () => {
    const highlights = Array.from({ length: MAX_HIGHLIGHTS }, (_, index) =>
      photo('b', `h${index}`),
    );
    expect(highlights).toHaveLength(60);
    expectSkipped({ kind: 'star', ...I1 }, { highlights });
    expect(after({ kind: 'star', ...I1 }, { highlights: highlights.slice(1) }).highlights).toEqual([
      ...highlights.slice(1),
      I1,
    ]);
    // One that is a highlight already needs no more room.
    after({ kind: 'star', ...highlights[0] }, { highlights });
  });

  it('lose their star, and may be suggested again', () => {
    const unstarred = after(
      { kind: 'unstar', ...I1 },
      { highlights: [photo('a', 'i2'), I1], cover: I1 },
    );
    expect(unstarred).toEqual(collection({ highlights: [photo('a', 'i2')], cover: I1 }));
  });

  it('are the cover, in place of the one before', () => {
    const covered = after({ kind: 'chooseCover', ...I1 }, { cover: photo('b', 'i2') });
    expect(covered).toEqual(collection({ cover: I1 }));
  });

  it('are neither highlight nor cover once they are not wanted', () => {
    const dismissed = after(
      { kind: 'dismiss', ...I1 },
      {
        highlights: [I1, photo('a', 'i2')],
        cover: I1,
        dismissedImages: ['i0'],
      },
    );
    expect(dismissed).toEqual(
      collection({
        highlights: [photo('a', 'i2')],
        dismissedImages: ['i0', 'i1'],
      }),
    );
    expect('cover' in dismissed).toBe(false);
  });

  it.each([photo('a', 'i2'), photo('b', 'i1')])('leave another cover: %o', (cover) => {
    expect(after({ kind: 'dismiss', ...I1 }, { cover }).cover).toEqual(cover);
  });

  it('are forgotten as not wanted after 500 others', () => {
    const dismissedImages = Array.from({ length: 500 }, (_, index) => `d${index}`);
    const dismissed = after({ kind: 'dismiss', ...I1 }, { dismissedImages });
    expect(dismissed.dismissedImages).toEqual([...dismissedImages.slice(1), 'i1']);
  });

  it.each(['star', 'chooseCover', 'dismiss'])('cannot %s without their ride', (kind) => {
    expectSkipped({ kind, tourId: 'gone', imageId: 'i1' });
  });
});

describe('what is written about a ride', () => {
  const textOf = (tourId, texts = {}) => ({ tourId, title: '', text: '', quote: '', ...texts });

  it('is added, and changed field by field', () => {
    const write = { kind: 'write', tourId: 'a', texts: { quote: 'Bends!' } };
    expect(after(write, { texts: [textOf('b', { title: 'B' })] }).texts).toEqual([
      textOf('b', { title: 'B' }),
      textOf('a', { quote: 'Bends!' }),
    ]);
    expect(after(write, { texts: [textOf('a', { title: 'A', quote: 'old' })] }).texts).toEqual([
      textOf('a', { title: 'A', quote: 'Bends!' }),
    ]);
  });

  it.each(['title', 'text', 'quote'])('is kept while there is a %s', (part) => {
    const write = { kind: 'write', tourId: 'a', texts: { [part]: 'x' } };
    expect(after(write).texts).toEqual([textOf('a', { [part]: 'x' })]);
  });

  it('is gone when nothing is left of it', () => {
    const write = { kind: 'write', tourId: 'a', texts: { title: ' ' } };
    expect(after(write, { texts: [textOf('a', { title: 'A' }), textOf('b')] }).texts).toEqual([
      textOf('b'),
    ]);
  });

  it('needs its ride', () => {
    expectSkipped({ kind: 'write', tourId: 'gone', texts: { title: 'x' } });
  });
});
