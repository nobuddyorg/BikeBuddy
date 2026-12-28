'use strict';

const { randomUUID } = require('node:crypto');
const {
  MAX_COLLECTION_ITEMS,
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
  PLAN_ID,
  SAVE_ID,
  collectionDocument,
} = require('../../test/fixtures/collections');
const { TRIP_BODY, TRIP_HELPERS, tripDocument } = require('../../test/fixtures/trips');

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

  it('accepts one from before planned routes were held, which names none', () => {
    const { planIds, itemOrder, ...fromBefore } = COLLECTION_BODY;

    expect([planIds, itemOrder]).toHaveLength(2);
    expect(collectionSchema.parse(fromBefore)).toStrictEqual(fromBefore);
    const full = { ...fromBefore, tourIds: uuids(MAX_COLLECTION_ITEMS) };
    expect(collectionSchema.safeParse(full).success).toBe(true);
  });

  it('accepts an order that names something it does not hold, which says nothing', () => {
    expect(accepts({ itemOrder: [SAVE_ID] })).toBe(true);
  });

  it('holds 200 rides and planned routes together and not one more', () => {
    const holds = (tours, plans) => accepts({ tourIds: uuids(tours), planIds: uuids(plans) });

    expect([holds(120, 80), holds(121, 80), holds(120, 81)]).toEqual([true, false, false]);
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
    ['a plan id that is no UUID', { planIds: ['p1'] }],
    ['a place in the order that is no UUID', { itemOrder: ['p1'] }],
    ['a dismissed image that is no UUID', { dismissedImages: ['i1'] }],
    ['a highlight without its tour', { highlights: [{ imageId: IMAGE_ID }] }],
    ['a highlight without its image', { highlights: [{ tourId: TOUR_ID }] }],
    ['a cover without its image', { cover: { tourId: TOUR_ID } }],
    ['a text without its tour', { texts: [{ ...TEXT, tourId: undefined }] }],
    ['a field it does not know', { theme: 'dark' }],
    ['a rule that is none', { rule: { year: '2026' } }],
    ['a field it does not know in a highlight', { highlights: [{ ...PICTURE, url: 'x' }] }],
    ['a field it does not know in a text', { texts: [{ ...TEXT, html: 'x' }] }],
  ])('refuses %s', (_title, change) => {
    expect(accepts(change)).toBe(false);
  });

  it.each([
    ['tour', { tourIds: [TOUR_ID, TOUR_ID] }],
    ['plan', { planIds: [PLAN_ID, PLAN_ID] }],
    ['place in the order', { itemOrder: [PLAN_ID, PLAN_ID] }],
    ['highlight', { highlights: [PICTURE, PICTURE] }],
    ['dismissed image', { dismissedImages: [IMAGE_ID, IMAGE_ID] }],
    ['text of a tour', { texts: [TEXT, { ...TEXT, title: 'Second' }] }],
  ])('refuses the same %s twice', (_title, change) => {
    expect(accepts(change)).toBe(false);
  });

  it.each([
    ['tours', MAX_COLLECTION_ITEMS, 200, (count) => ({ tourIds: uuids(count), planIds: [] })],
    [
      'planned routes',
      MAX_COLLECTION_ITEMS,
      200,
      (count) => ({ planIds: uuids(count), tourIds: [] }),
    ],
    ['places in the order', MAX_COLLECTION_ITEMS, 200, (count) => ({ itemOrder: uuids(count) })],
    ['highlights', MAX_CHOSEN_HIGHLIGHTS, 60, (count) => ({ highlights: picturesOf(count) })],
    ['dismissed images', MAX_DISMISSED_IMAGES, 500, (count) => ({ dismissedImages: uuids(count) })],
    [
      'texts',
      MAX_COLLECTION_ITEMS,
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

describe('newCollectionDocument of a collection filled by a rule', () => {
  const create = (rule) =>
    newCollectionDocument({
      collectionId: COLLECTION_ID,
      userId: 'u1',
      collection: { ...COLLECTION_BODY, rule },
      createdAt: NOW,
    });

  it('stores the rule, and an empty one not at all', () => {
    expect(create({ name: 'Alps' }).rule).toEqual({ name: 'Alps' });
    expect(create({})).not.toHaveProperty('rule');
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

  it('keeps the own picture, which no save sends', () => {
    const saveOver = (stored) =>
      savedCollectionDocument(stored, {
        collection: COLLECTION_BODY,
        saveId: SAVE_ID,
        updatedAt: NOW,
      });

    expect(saveOver(collectionDocument({ ownCoverId: 'c1' })).ownCoverId).toBe('c1');
    expect(saveOver(collectionDocument())).not.toHaveProperty('ownCoverId');
    expect(collectionSchema.safeParse({ ...COLLECTION_BODY, ownCoverId: 'c1' }).success).toBe(
      false,
    );
  });

  describe('of a page from before planned routes were held', () => {
    const { planIds, itemOrder, ...collection } = COLLECTION_BODY;
    const saveOver = (stored) =>
      savedCollectionDocument(stored, { collection, saveId: SAVE_ID, updatedAt: NOW });

    it('takes none out, and leaves their order', () => {
      expect(saveOver(collectionDocument())).toMatchObject({ planIds, itemOrder });
    });

    it('adds no order where there was none', () => {
      const saved = saveOver(collectionDocument({ itemOrder: undefined }));

      expect(saved.planIds).toEqual(planIds);
      expect(saved).not.toHaveProperty('itemOrder');
    });

    it('adds nothing to a collection that never held one', () => {
      const saved = saveOver(collectionDocument({ planIds: undefined, itemOrder: undefined }));

      expect(saved).not.toHaveProperty('planIds');
    });

    it('is told from one that takes the last of them out', () => {
      const saved = savedCollectionDocument(collectionDocument(), {
        collection: { ...collection, planIds: [] },
        saveId: SAVE_ID,
        updatedAt: NOW,
      });

      expect(saved.planIds).toEqual([]);
      expect(saved).not.toHaveProperty('itemOrder');
    });
  });

  it('adds nothing of a collection to a trip', () => {
    const saved = savedCollectionDocument(
      tripDocument({ planIds: [PLAN_ID], rule: { year: 2026 } }),
      {
        collection: TRIP_BODY,
        saveId: SAVE_ID,
        updatedAt: NOW,
      },
    );

    expect(saved).not.toHaveProperty('planIds');
    expect(saved).not.toHaveProperty('rule');
  });

  it('leaves list, costs and papers of a trip to a page that knows of none, and empties them', () => {
    const { list, costs } = TRIP_HELPERS;
    const saveWith = (changes, stored = TRIP_HELPERS) =>
      savedCollectionDocument(tripDocument(stored), {
        collection: { ...TRIP_BODY, ...changes },
        saveId: SAVE_ID,
        updatedAt: NOW,
      });
    const EMPTY = { list: [], costs: { lines: [] }, papers: [] };

    expect(saveWith({})).toMatchObject(TRIP_HELPERS);
    expect(saveWith(EMPTY)).toMatchObject(EMPTY);
    expect(saveWith({ papers: [] })).toMatchObject({ list, costs, papers: [] });
    expect(Object.keys(saveWith({}, { list }))).not.toContain('costs');
  });

  it.each([
    ['collection', COLLECTION_BODY, collectionDocument],
    ['trip', TRIP_BODY, tripDocument],
  ])('keeps a %s archived for a page that knows no archive, until it is taken out', (...given) => {
    const [, body, documentWith] = given;
    const saveWith = (changes, stored) =>
      savedCollectionDocument(documentWith(stored), {
        collection: { ...body, ...changes },
        saveId: SAVE_ID,
        updatedAt: NOW,
      });

    expect(saveWith({}, { archived: true }).archived).toBe(true);
    expect(saveWith({ archived: false }, { archived: true }).archived).toBe(false);
    expect(saveWith({}, {})).not.toHaveProperty('archived');
  });

  it('keeps the cover of a trip for a page that knows of none', () => {
    const cover = { tourId: TOUR_ID, imageId: IMAGE_ID };
    const saved = savedCollectionDocument(tripDocument({ cover }), {
      collection: TRIP_BODY,
      saveId: SAVE_ID,
      updatedAt: NOW,
    });

    expect(saved.cover).toEqual(cover);
  });

  it('adds no helpers of a trip to a collection', () => {
    const saved = savedCollectionDocument(collectionDocument(TRIP_HELPERS), {
      collection: COLLECTION_BODY,
      saveId: SAVE_ID,
      updatedAt: NOW,
    });

    expect(saved).not.toHaveProperty('list');
  });

  it('ends a rule with an empty one, and leaves it to a page that knows of none', () => {
    const RULE = { year: 2026, leftOut: [TOUR_ID] };
    const saveWith = (rule) =>
      savedCollectionDocument(collectionDocument({ rule: RULE }), {
        collection: { ...COLLECTION_BODY, ...rule },
        saveId: SAVE_ID,
        updatedAt: NOW,
      });

    expect(saveWith({}).rule).toEqual(RULE);
    expect(saveWith({ rule: { minKm: 100 } }).rule).toEqual({ minKm: 100 });
    expect(saveWith({ rule: {} })).not.toHaveProperty('rule');
  });

  it('remembers the last ten saves', () => {
    const recentSaveIds = uuids(10);

    expect(save(collectionDocument({ recentSaveIds })).recentSaveIds).toEqual([
      ...recentSaveIds.slice(1),
      SAVE_ID,
    ]);
  });
});
