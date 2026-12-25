import { describe, it, expect } from 'vitest';
import {
  MAX_COLLECTION_TOURS,
  MAX_HIGHLIGHTS,
  applyOperations,
  collectionBody,
  collectionRides,
  collectionTotals,
  newCollection,
} from '../src/lib/collections.js';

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
  if (operation.kind !== 'moveRide') {
    expect(applyOperations(document, [operation])).toEqual({ document, skipped: [] });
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
      highlights: [],
      dismissedImages: [],
      texts: [],
    });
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
  });
});

describe('collectionRides', () => {
  const tours = [
    { id: 'a', name: 'last', createdAt: '2026-06-03T08:00:00Z' },
    { id: 'b', name: 'first', createdAt: '2026-06-01T08:00:00Z' },
    { id: 'c', name: 'middle', createdAt: '2026-06-02T08:00:00Z' },
    { id: 'x', name: 'elsewhere', createdAt: '2026-06-02T08:00:00Z' },
  ];
  const namesOf = (changes) =>
    collectionRides({ collection: collection(changes), tours }).map(({ tour }) => tour.name);

  it('puts them in the order they were ridden, or in the rider’s own', () => {
    expect(namesOf()).toEqual(['first', 'middle', 'last']);
    expect(namesOf({ order: 'own' })).toEqual(['last', 'first', 'middle']);
  });

  it('numbers them, each with a line that differs from its neighbour’s', () => {
    const rides = collectionRides({ collection: collection(), tours });
    expect(rides).toEqual([
      { tour: tours[1], number: 1, colour: '#1d4ed8', dashed: false },
      { tour: tours[2], number: 2, colour: '#a84f08', dashed: false },
      { tour: tours[0], number: 3, colour: '#0a7699', dashed: false },
    ]);
  });

  it('leaves out a deleted tour, without a gap in numbers or colours', () => {
    const rides = collectionRides({
      collection: collection({ order: 'own' }),
      tours: tours.filter(({ id }) => id !== 'b'),
    });
    expect(rides.map(({ tour, number }) => [tour.id, number])).toEqual([
      ['a', 1],
      ['c', 2],
    ]);
  });

  it('never gives neighbours one colour, up to the largest collection', () => {
    const many = Array.from({ length: MAX_COLLECTION_TOURS }, (_, index) => ({
      id: `t${index}`,
      name: '',
      createdAt: '2026-06-01T08:00:00Z',
    }));
    const rides = collectionRides({
      collection: collection({ tourIds: many.map(({ id }) => id) }),
      tours: many,
    });

    expect(rides).toHaveLength(200);
    for (const [index, { colour }] of rides.slice(1).entries()) {
      expect(colour).not.toBe(rides[index].colour);
    }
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
      { kind: 'addRides', tourIds: ['d'] },
      { kind: 'star', tourId: 'd', imageId: 'i2' },
    ]);

    expect(document).toEqual(
      collection({
        name: 'Dolomites',
        tourIds: ['a', 'b', 'c', 'd'],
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

describe('the order of a collection', () => {
  it('goes back to the dates, and keeps the rider’s own for later', () => {
    const sorted = after({ kind: 'sortByDate' }, { order: 'own', tourIds: ['c', 'a'] });
    expect(sorted).toEqual(collection({ tourIds: ['c', 'a'] }));
  });

  it('becomes the rider’s own as it is on screen, with what came and went elsewhere', () => {
    const sorted = after({ kind: 'sortByHand', tourIds: ['c', 'gone', 'a'] });
    expect(sorted).toEqual(collection({ order: 'own', tourIds: ['c', 'a', 'b'] }));
  });

  it('moves a ride before another, either way, or to the end', () => {
    const move = (tourId, beforeId) => after({ kind: 'moveRide', tourId, beforeId }).tourIds;
    expect(move('c', 'a')).toEqual(['c', 'a', 'b']);
    expect(move('a', 'c')).toEqual(['b', 'a', 'c']);
    expect(move('a', '')).toEqual(['b', 'c', 'a']);
  });

  it('cannot move a ride that is gone, before one that is gone, or before itself', () => {
    expectSkipped({ kind: 'moveRide', tourId: 'gone', beforeId: 'a' });
    expectSkipped({ kind: 'moveRide', tourId: 'a', beforeId: 'gone' });
    expectSkipped({ kind: 'moveRide', tourId: 'a', beforeId: 'a' });
  });
});

describe('the rides of a collection', () => {
  it('are each in it once', () => {
    expect(after({ kind: 'addRides', tourIds: ['d', 'b', 'd'] }).tourIds).toEqual([
      'a',
      'b',
      'c',
      'd',
    ]);
  });

  it('are at most as many as the API takes', () => {
    const tourIds = Array.from({ length: MAX_COLLECTION_TOURS - 1 }, (_, index) => `t${index}`);
    expect(after({ kind: 'addRides', tourIds: ['d'] }, { tourIds }).tourIds).toHaveLength(200);
    expectSkipped({ kind: 'addRides', tourIds: ['d', 'e'] }, { tourIds });
  });

  it('take with them what was chosen and written about them', () => {
    const kept = {
      highlights: [photo('b', 'i2')],
      dismissedImages: ['i9'],
      texts: [{ tourId: 'b', title: 'B', text: '', quote: '' }],
    };
    const removed = after(
      { kind: 'removeRides', tourIds: ['a', 'c', 'gone'] },
      {
        ...kept,
        highlights: [photo('a', 'i1'), ...kept.highlights],
        texts: [{ tourId: 'c', title: 'C', text: '', quote: '' }, ...kept.texts],
        cover: photo('a', 'i1'),
      },
    );
    expect(removed).toEqual(collection({ ...kept, tourIds: ['b'] }));
    expect('cover' in removed).toBe(false);
  });

  it('leave the cover of another ride', () => {
    const cover = photo('b', 'i2');
    expect(after({ kind: 'removeRides', tourIds: ['a'] }, { cover }).cover).toEqual(cover);
  });
});

describe('the photos of a collection', () => {
  const I1 = { tourId: 'a', imageId: 'i1' };

  it('are starred once, also after they were not wanted', () => {
    const starred = after(
      { kind: 'star', ...I1 },
      { highlights: [photo('b', 'i1'), photo('a', 'i2')], dismissedImages: ['i0', 'i1'] },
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
      { highlights: [I1, photo('a', 'i2')], cover: I1, dismissedImages: ['i0'] },
    );
    expect(dismissed).toEqual(
      collection({ highlights: [photo('a', 'i2')], dismissedImages: ['i0', 'i1'] }),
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
