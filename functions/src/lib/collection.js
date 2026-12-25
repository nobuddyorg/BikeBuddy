// @ts-check
'use strict';

const { z } = require('zod');
const { nameSchema, descriptionSchema, NAME_MAX_LENGTH } = require('./validation');
const { COLLECTION_SCHEMA_VERSION } = require('./schemaVersion');
const { tripFields, isConsistentTrip, textsOfTrip } = require('./tripSchema');

const MAX_COLLECTIONS_PER_USER = 100;
const MAX_COLLECTION_TOURS = 200;
const MAX_CHOSEN_HIGHLIGHTS = 60;
const MAX_DISMISSED_IMAGES = 500;
// The texts of 200 tours, or of a trip's days and stays, at their longest would outgrow both the
// request body and a cheap write.
const MAX_COLLECTION_CHARACTERS = 100_000;
const REMEMBERED_SAVES = 10;
const COLLECTION_KINDS = ['collection', 'trip'];

const listWithoutRepeats = (itemSchema, { max, keyOf }) =>
  z
    .array(itemSchema)
    .max(max)
    .refine((items) => new Set(items.map(keyOf)).size === items.length);
const itself = (value) => value;

const pictureSchema = z.strictObject({ tourId: z.uuid(), imageId: z.uuid() });
const tourTextSchema = z.strictObject({
  tourId: z.uuid(),
  title: z.string().trim().max(NAME_MAX_LENGTH),
  text: descriptionSchema,
  quote: descriptionSchema,
});
const collectionFields = {
  kind: z.literal('collection'),
  name: nameSchema,
  description: descriptionSchema,
  order: z.enum(['date', 'own']),
  tourIds: listWithoutRepeats(z.uuid(), { max: MAX_COLLECTION_TOURS, keyOf: itself }),
  highlights: listWithoutRepeats(pictureSchema, {
    max: MAX_CHOSEN_HIGHLIGHTS,
    keyOf: ({ imageId }) => imageId,
  }),
  dismissedImages: listWithoutRepeats(z.uuid(), { max: MAX_DISMISSED_IMAGES, keyOf: itself }),
  cover: pictureSchema.optional(),
  texts: listWithoutRepeats(tourTextSchema, {
    max: MAX_COLLECTION_TOURS,
    keyOf: ({ tourId }) => tourId,
  }),
};

const textsOfCollection = ({ name, description, texts }) => [
  name,
  description,
  ...texts.flatMap(({ title, text, quote }) => [title, text, quote]),
];
const isShortEnough = (/** @type {(string | undefined)[]} */ texts) =>
  texts.join('').length <= MAX_COLLECTION_CHARACTERS;

// Zod otherwise also asks about a value with a wrong date or too many days, which these cannot read.
const ONCE_WELL_FORMED = {
  when: (/** @type {{ issues: unknown[] }} */ { issues }) => issues.length === 0,
};

// Strict, so that a field this version does not know is refused instead of silently lost.
const schemaWith = (/** @type {z.ZodRawShape} */ idField) =>
  z.discriminatedUnion('kind', [
    z
      .strictObject({ ...idField, ...collectionFields })
      .refine((collection) => isShortEnough(textsOfCollection(collection)), ONCE_WELL_FORMED),
    z
      .strictObject({ ...idField, ...tripFields })
      .refine(
        (trip) => isConsistentTrip(trip) && isShortEnough(textsOfTrip(trip)),
        ONCE_WELL_FORMED,
      ),
  ]);
const collectionSchema = schemaWith({});
// The app picks the id, so a create whose answer got lost can be sent again and is stored once.
const newCollectionSchema = schemaWith({ id: z.uuid() });
// `revision` as the rider last read it; `saveId` names this save, however often it is sent.
const collectionSaveSchema = z.strictObject({
  saveId: z.uuid(),
  revision: z.int().min(1),
  collection: collectionSchema,
});

/** @typedef {z.infer<typeof collectionSchema>} Collection */

/** Whether this version can read the document: a later release may store further kinds beside it. */
const isKnownKind = ({ kind }) => COLLECTION_KINDS.includes(kind);

/**
 * @param {{ collectionId: string, userId: string, collection: Collection, createdAt: Date }} creation
 */
const newCollectionDocument = ({ collectionId, userId, collection, createdAt }) => ({
  id: collectionId,
  userId,
  schemaVersion: COLLECTION_SCHEMA_VERSION,
  ...collection,
  recentSaveIds: [],
  revision: 1,
  createdAt: createdAt.toISOString(),
  updatedAt: createdAt.toISOString(),
});

/**
 * @param {{ id: string, userId: string, recentSaveIds: string[], revision: number,
 *   createdAt: string }} stored
 * @param {{ collection: Collection, saveId: string, updatedAt: Date }} save
 */
const savedCollectionDocument = (
  { id, userId, recentSaveIds, revision, createdAt },
  { collection, saveId, updatedAt },
) => ({
  id,
  userId,
  schemaVersion: COLLECTION_SCHEMA_VERSION,
  ...collection,
  recentSaveIds: [...recentSaveIds, saveId].slice(-REMEMBERED_SAVES),
  revision: revision + 1,
  createdAt,
  updatedAt: updatedAt.toISOString(),
});

module.exports = {
  MAX_COLLECTIONS_PER_USER,
  MAX_COLLECTION_TOURS,
  MAX_CHOSEN_HIGHLIGHTS,
  MAX_DISMISSED_IMAGES,
  collectionSchema,
  newCollectionSchema,
  collectionSaveSchema,
  isKnownKind,
  newCollectionDocument,
  savedCollectionDocument,
};
