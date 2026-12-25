'use strict';

const { randomUUID } = require('node:crypto');
const {
  MAX_COLLECTION_TOURS,
  MAX_CHOSEN_HIGHLIGHTS,
  MAX_DISMISSED_IMAGES,
  collectionSchema,
  newCollectionSchema,
  collectionSaveSchema,
  isKnownKind,
  newCollectionDocument,
  savedCollectionDocument,
} = require('./collection');
const {
  COLLECTION_BODY,
  COLLECTION_ID,
  TOUR_ID,
  IMAGE_ID,
  SAVE_ID,
  collectionDocument,
} = require('../../test/fixtures/collections');

const NOW = new Date('2026-03-01T12:00:00.000Z');
const PICTURE = { tourId: TOUR_ID, imageId: IMAGE_ID };
const TEXT = { tourId: TOUR_ID, title: '', text: '', quote: '' };
const accepts = (change) => collectionSchema.safeParse({ ...COLLECTION_BODY, ...change }).success;
const uuids = (count) => Array.from({ length: count }, () => randomUUID());
const picturesOf = (count) => uuids(count).map((imageId) => ({ tourId: TOUR_ID, imageId }));

describe('collectionSchema', () => {
  it('keeps a complete collection as it is', () => {
    expect(collectionSchema.parse(COLLECTION_BODY)).toStrictEqual(COLLECTION_BODY);
  });

  it('accepts a new collection without tours, texts or a cover', () => {
    const { cover, ...withoutCover } = COLLECTION_BODY;
    const empty = {
      ...withoutCover,
      description: '',
      order: 'date',
      tourIds: [],
      highlights: [],
      dismissedImages: [],
      texts: [],
    };

    expect(cover).toBeDefined();
    expect(collectionSchema.parse(empty)).toStrictEqual(empty);
  });

  it('trims every text', () => {
    const collection = collectionSchema.parse({
      ...COLLECTION_BODY,
      name: ' Alps ',
      description: ' Passes ',
      texts: [{ tourId: TOUR_ID, title: ' Up ', text: ' Rain ', quote: ' Never ' }],
    });

    expect(collection).toMatchObject({
      name: 'Alps',
      description: 'Passes',
      texts: [{ title: 'Up', text: 'Rain', quote: 'Never' }],
    });
  });

  it.each([
    'kind',
    'name',
    'description',
    'order',
    'tourIds',
    'highlights',
    'dismissedImages',
    'texts',
  ])('refuses a collection without %s, which a save would otherwise empty', (field) => {
    expect(accepts({ [field]: undefined })).toBe(false);
  });

  it.each([
    ['a kind it does not know', { kind: 'journal' }],
    ['an empty name', { name: ' ' }],
    ['an order it does not know', { order: 'name' }],
    ['a tour id that is no UUID', { tourIds: ['t1'] }],
    ['a dismissed image that is no UUID', { dismissedImages: ['i1'] }],
    ['a highlight without its tour', { highlights: [{ imageId: IMAGE_ID }] }],
    ['a highlight without its image', { highlights: [{ tourId: TOUR_ID }] }],
    ['a cover without its image', { cover: { tourId: TOUR_ID } }],
    ['a text without its tour', { texts: [{ ...TEXT, tourId: undefined }] }],
    ['a field it does not know', { rule: { year: 2026 } }],
    ['a field it does not know in a highlight', { highlights: [{ ...PICTURE, url: 'x' }] }],
    ['a field it does not know in a text', { texts: [{ ...TEXT, html: 'x' }] }],
  ])('refuses %s', (_title, change) => {
    expect(accepts(change)).toBe(false);
  });

  it.each([
    ['tour', { tourIds: [TOUR_ID, TOUR_ID] }],
    ['highlight', { highlights: [PICTURE, PICTURE] }],
    ['dismissed image', { dismissedImages: [IMAGE_ID, IMAGE_ID] }],
    ['text of a tour', { texts: [TEXT, { ...TEXT, title: 'Second' }] }],
  ])('refuses the same %s twice', (_title, change) => {
    expect(accepts(change)).toBe(false);
  });

  it.each([
    ['tours', MAX_COLLECTION_TOURS, 200, (count) => ({ tourIds: uuids(count) })],
    ['highlights', MAX_CHOSEN_HIGHLIGHTS, 60, (count) => ({ highlights: picturesOf(count) })],
    ['dismissed images', MAX_DISMISSED_IMAGES, 500, (count) => ({ dismissedImages: uuids(count) })],
    [
      'texts',
      MAX_COLLECTION_TOURS,
      200,
      (count) => ({ texts: uuids(count).map((tourId) => ({ ...TEXT, tourId })) }),
    ],
    ['characters of a name', 200, 200, (count) => ({ name: 'x'.repeat(count) })],
    ['characters of a description', 2000, 2000, (count) => ({ description: 'x'.repeat(count) })],
    [
      'characters of a title',
      200,
      200,
      (count) => ({ texts: [{ ...TEXT, title: 'x'.repeat(count) }] }),
    ],
    [
      'characters of a text',
      2000,
      2000,
      (count) => ({ texts: [{ ...TEXT, text: 'x'.repeat(count) }] }),
    ],
    [
      'characters of a quote',
      2000,
      2000,
      (count) => ({ texts: [{ ...TEXT, quote: 'x'.repeat(count) }] }),
    ],
  ])('accepts %s up to the limit and none past it', (_title, limit, expected, changeWith) => {
    expect(limit).toBe(expected);
    expect([accepts(changeWith(limit)), accepts(changeWith(limit + 1))]).toEqual([true, false]);
  });

  // 48 full texts are 96,000 characters; name, description, title and quote make up the rest.
  it('accepts 100,000 characters of text in all and not one more', () => {
    const withQuote = (length) => ({
      name: 'x'.repeat(200),
      description: 'x'.repeat(1800),
      texts: [
        ...uuids(48).map((tourId) => ({ ...TEXT, tourId, text: 'x'.repeat(2000) })),
        { ...TEXT, title: 'x'.repeat(200), quote: 'x'.repeat(length) },
      ],
    });

    expect([accepts(withQuote(1800)), accepts(withQuote(1801))]).toEqual([true, false]);
  });
});

describe('newCollectionSchema', () => {
  it('is a collection with the id it is to have', () => {
    const creation = { ...COLLECTION_BODY, id: COLLECTION_ID };

    expect(newCollectionSchema.parse(creation)).toStrictEqual(creation);
  });

  it.each([
    ['without an id', {}],
    ['with an id that is no UUID', { id: 'chosen' }],
    ['with an owner', { id: COLLECTION_ID, userId: 'u2' }],
    [
      'with more text than a collection holds',
      {
        id: COLLECTION_ID,
        texts: uuids(51).map((tourId) => ({ ...TEXT, tourId, text: 'x'.repeat(2000) })),
      },
    ],
  ])('refuses one %s', (_title, change) => {
    expect(newCollectionSchema.safeParse({ ...COLLECTION_BODY, ...change }).success).toBe(false);
  });
});

describe('collectionSaveSchema', () => {
  const SAVE = { saveId: SAVE_ID, revision: 1, collection: COLLECTION_BODY };

  it('names the save and the revision it changes', () => {
    expect(collectionSaveSchema.parse(SAVE)).toStrictEqual(SAVE);
  });

  it.each([
    ['without a save id', { saveId: undefined }],
    ['with a save id that is no UUID', { saveId: 'first' }],
    ['without a revision', { revision: undefined }],
    ['with revision 0', { revision: 0 }],
    ['with half a revision', { revision: 1.5 }],
    ['without the collection', { collection: undefined }],
    ['with a collection that is not valid', { collection: { ...COLLECTION_BODY, name: '' } }],
    ['with a field it does not know', { force: true }],
  ])('refuses a save %s', (_title, change) => {
    expect(collectionSaveSchema.safeParse({ ...SAVE, ...change }).success).toBe(false);
  });
});

describe('isKnownKind', () => {
  it('knows a collection and a trip, and not what a later release stores beside them', () => {
    expect(isKnownKind({ kind: 'collection' })).toBe(true);
    expect(isKnownKind({ kind: 'trip' })).toBe(true);
    expect(isKnownKind({ kind: 'journal' })).toBe(false);
  });
});

describe('newCollectionDocument', () => {
  it('is the collection as its first revision, owned by the caller', () => {
    expect(
      newCollectionDocument({
        collectionId: COLLECTION_ID,
        userId: 'u1',
        collection: COLLECTION_BODY,
        createdAt: NOW,
      }),
    ).toStrictEqual(
      collectionDocument({
        revision: 1,
        createdAt: NOW.toISOString(),
        updatedAt: NOW.toISOString(),
      }),
    );
  });
});

describe('savedCollectionDocument', () => {
  const save = (stored) =>
    savedCollectionDocument(stored, {
      collection: { ...COLLECTION_BODY, name: 'Dolomites' },
      saveId: SAVE_ID,
      updatedAt: NOW,
    });

  it('is the next revision, and remembers its save', () => {
    expect(save(collectionDocument())).toStrictEqual(
      collectionDocument({
        name: 'Dolomites',
        recentSaveIds: [SAVE_ID],
        revision: 4,
        updatedAt: NOW.toISOString(),
      }),
    );
  });

  it('keeps nothing that the save left out, nor what Cosmos added', () => {
    const { cover, ...withoutCover } = COLLECTION_BODY;
    const stored = collectionDocument({ cover, _etag: '"1"', _ts: 1 });

    const saved = savedCollectionDocument(stored, {
      collection: withoutCover,
      saveId: SAVE_ID,
      updatedAt: NOW,
    });

    expect(saved).not.toHaveProperty('cover');
    expect(Object.keys(saved).filter((key) => key.startsWith('_'))).toEqual([]);
  });

  it('remembers the last ten saves', () => {
    const recentSaveIds = uuids(10);

    expect(save(collectionDocument({ recentSaveIds })).recentSaveIds).toEqual([
      ...recentSaveIds.slice(1),
      SAVE_ID,
    ]);
  });
});
