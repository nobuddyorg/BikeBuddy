// @ts-check
'use strict';

const { z } = require('zod');
const {
  nameSchema,
  titleSchema,
  descriptionSchema,
  listWithoutRepeats,
  idListSchema,
} = require('./validation');
const { COLLECTION_SCHEMA_VERSION } = require('./schemaVersion');
const { ruleSchema, ruleAfter } = require('./collectionRule');
const { HELPER_FIELDS } = require('./tripHelperSchema');
const { tripFields, isConsistentTrip, textsOfTrip } = require('./tripSchema');

const MAX_COLLECTIONS_PER_USER = 100;
// Rides and planned routes together.
const MAX_COLLECTION_ITEMS = 200;
const MAX_CHOSEN_HIGHLIGHTS = 60;
const MAX_DISMISSED_IMAGES = 500;
// The texts of 200 tours, or of a trip's days and stays, at their longest would outgrow both the
// request body and a cheap write.
const MAX_COLLECTION_CHARACTERS = 100_000;
const REMEMBERED_SAVES = 10;
const COLLECTION_KINDS = ['collection', 'trip'];

const pictureSchema = z.strictObject({ tourId: z.uuid(), imageId: z.uuid() });
const tourTextSchema = z.strictObject({
  tourId: z.uuid(),
  title: titleSchema,
  text: descriptionSchema,
  quote: descriptionSchema,
});
// Of either kind. A trip's cover is a photo of one of its rides.
const sharedFields = {
  cover: pictureSchema.optional(),
  archived: z.boolean().optional(),
};
const collectionFields = {
  ...sharedFields,
  kind: z.literal('collection'),
  name: nameSchema,
  description: descriptionSchema,
  order: z.enum(['date', 'own']),
  tourIds: idListSchema(MAX_COLLECTION_ITEMS),
  planIds: idListSchema(MAX_COLLECTION_ITEMS).optional(),
  // The rider's own order of both; an id that names neither says nothing, and does no harm.
  itemOrder: idListSchema(MAX_COLLECTION_ITEMS).optional(),
  highlights: listWithoutRepeats(pictureSchema, {
    max: MAX_CHOSEN_HIGHLIGHTS,
    keyOf: ({ imageId }) => imageId,
  }),
  dismissedImages: idListSchema(MAX_DISMISSED_IMAGES),
  texts: listWithoutRepeats(tourTextSchema, {
    max: MAX_COLLECTION_ITEMS,
    keyOf: ({ tourId }) => tourId,
  }),
  rule: ruleSchema.optional(),
};

const textsOfCollection = ({ name, description, texts }) => [
  name,
  description,
  ...texts.flatMap(({ title, text, quote }) => [title, text, quote]),
];
const hasRoomForItems = (
  /** @type {{ tourIds: string[], planIds?: string[] }} */ { tourIds, planIds = [] },
) => tourIds.length + planIds.length <= MAX_COLLECTION_ITEMS;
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
      .refine(
        (collection) => hasRoomForItems(collection) && isShortEnough(textsOfCollection(collection)),
        ONCE_WELL_FORMED,
      ),
    z
      .strictObject({ ...idField, ...tripFields, ...sharedFields })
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

/** @param {{ rule?: import('./collectionRule').Rule }} stored @param {Collection} collection */
function withRuleAfter(stored, collection) {
  if (collection.kind !== 'collection') return collection;
  const { rule, ...withoutRule } = collection;
  return { ...withoutRule, ...ruleAfter(stored, { rule }) };
}

/**
 * @param {{ collectionId: string, userId: string, collection: Collection, createdAt: Date }} creation
 */
const newCollectionDocument = ({ collectionId, userId, collection, createdAt }) => ({
  id: collectionId,
  userId,
  schemaVersion: COLLECTION_SCHEMA_VERSION,
  ...withRuleAfter({}, collection),
  recentSaveIds: [],
  revision: 1,
  createdAt: createdAt.toISOString(),
  updatedAt: createdAt.toISOString(),
});

/**
 * A page from before planned routes were held names none in its save, and must not take them out.
 *
 * @param {{ planIds?: string[], itemOrder?: string[] }} stored @param {Collection} collection
 */
function plansLeftAlone({ planIds, itemOrder }, collection) {
  const isFromBefore = collection.kind === 'collection' && collection.planIds === undefined;
  if (!isFromBefore || !planIds) return {};
  return { planIds, ...(itemOrder && { itemOrder }) };
}

const LEFT_ALONE = {
  collection: ['archived'],
  trip: ['archived', 'cover', ...HELPER_FIELDS],
};

/**
 * A page from before these fields sends none, and must not take them out. One that has emptied them
 * sends them empty.
 *
 * @param {Record<string, unknown>} stored @param {Collection} collection
 */
function newerFieldsLeftAlone(stored, collection) {
  const kept = LEFT_ALONE[collection.kind].filter(
    (field) => collection[field] === undefined && stored[field] !== undefined,
  );
  return Object.fromEntries(kept.map((field) => [field, stored[field]]));
}

/**
 * @param {{ id: string, userId: string, recentSaveIds: string[], revision: number,
 *   createdAt: string, planIds?: string[], itemOrder?: string[],
 *   rule?: import('./collectionRule').Rule, list?: unknown, costs?: unknown, papers?: unknown,
 *   archived?: boolean, cover?: unknown, ownCoverId?: string }} stored
 * @param {{ collection: Collection, saveId: string, updatedAt: Date }} save
 */
const savedCollectionDocument = (stored, { collection, saveId, updatedAt }) => ({
  id: stored.id,
  userId: stored.userId,
  schemaVersion: COLLECTION_SCHEMA_VERSION,
  ...withRuleAfter(stored, collection),
  ...plansLeftAlone(stored, collection),
  ...newerFieldsLeftAlone(stored, collection),
  // Never sent by the app, which uploads it on its own (lib/ownCover.js).
  ...(stored.ownCoverId && { ownCoverId: stored.ownCoverId }),
  recentSaveIds: [...stored.recentSaveIds, saveId].slice(-REMEMBERED_SAVES),
  revision: stored.revision + 1,
  createdAt: stored.createdAt,
  updatedAt: updatedAt.toISOString(),
});

module.exports = {
  MAX_COLLECTIONS_PER_USER,
  MAX_COLLECTION_ITEMS,
  MAX_CHOSEN_HIGHLIGHTS,
  MAX_DISMISSED_IMAGES,
  collectionSchema,
  newCollectionSchema,
  collectionSaveSchema,
  hasRoomForItems,
  isKnownKind,
  newCollectionDocument,
  savedCollectionDocument,
};
