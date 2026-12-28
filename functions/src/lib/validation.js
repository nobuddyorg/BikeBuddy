// @ts-check
'use strict';

const { toUSVString } = require('node:util');
const { z } = require('zod');
const { ERROR_KEYS, error } = require('./http');

// Stored as typed, only trimmed: the frontend writes user text through textContent (#574).
// Length limits apply to the trimmed text; the form fields' maxlength must match them.
const NAME_MAX_LENGTH = 200;
const DESCRIPTION_MAX_LENGTH = 2000;
// Half an emoji, as a text cut to a length ends in, is no text the database takes.
const textSchema = z.string().trim().overwrite(toUSVString);
const nameSchema = textSchema.min(1).max(NAME_MAX_LENGTH);
const titleSchema = textSchema.max(NAME_MAX_LENGTH);
const descriptionSchema = textSchema.max(DESCRIPTION_MAX_LENGTH);

// createdAt is editable but never accepted on upload.
const tourMetaSchema = z.object({
  name: nameSchema.optional(),
  description: descriptionSchema.optional(),
  createdAt: z.iso.datetime().optional(),
});

// The frontend shows these through i18n (frontend/src/locales/), never Zod's English.
const TOUR_META_ERROR_KEYS = {
  name: ERROR_KEYS.tourName,
  description: ERROR_KEYS.tourDescription,
  createdAt: ERROR_KEYS.tourDate,
};

function tourMetaError(zodError) {
  const [field] = zodError.issues[0].path;
  return error(400, TOUR_META_ERROR_KEYS[field] ?? ERROR_KEYS.tourInvalid);
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value) => typeof value === 'string' && UUID_PATTERN.test(value);

/**
 * @template {z.ZodType} T
 * @param {T} itemSchema
 * @param {{ max: number, keyOf: (item: z.infer<T>) => unknown }} list
 */
const listWithoutRepeats = (itemSchema, { max, keyOf }) =>
  z
    .array(itemSchema)
    .max(max)
    .refine((items) => new Set(items.map(keyOf)).size === items.length);
/** @param {number} max */
const idListSchema = (max) => listWithoutRepeats(z.uuid(), { max, keyOf: (id) => id });

/** @param {Record<string, unknown>} params @returns {string[]} names of the non-UUID params */
function invalidIdParams(params) {
  return Object.entries(params)
    .filter(([, value]) => !isUuid(value))
    .map(([name]) => name);
}

// Kept in step by hand with frontend/src/lib/i18n.js's SUPPORTED_LOCALES.
const SUPPORTED_LANGUAGE_CODES = ['en', 'de', 'es', 'fr', 'it', 'nl', 'pt'];
const languageSchema = z.enum(SUPPORTED_LANGUAGE_CODES);

// The planner's form offers the same limits (frontend/src/lib/planner.js).
const MAX_ROUTE_STOPS = 10;
const MAX_MOTORWAY_KM = 100;
const stopSchema = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});
const routeWishSchema = z.object({
  stops: z.array(stopSchema).min(2).max(MAX_ROUTE_STOPS),
  motorwayKm: z.number().min(0).max(MAX_MOTORWAY_KM),
  curvy: z.boolean(),
  roundTrip: z.boolean(),
  // A page or a plan from before there were these two says nothing of them.
  avoidTolls: z.boolean().default(false),
  avoidFerries: z.boolean().default(false),
});

// `through`: the line passes about there, and nobody stops.
const passedStopSchema = stopSchema.extend({ through: z.literal(true).optional() });
/** A wish to calculate and not to store, which may name places to pass. */
const routeRequestSchema = routeWishSchema
  .extend({ stops: z.array(passedStopSchema).min(2).max(MAX_ROUTE_STOPS) })
  // A motorway allowance, curves and the way back are counted from stop to stop.
  .refine(({ stops, motorwayKm, curvy, roundTrip }) => {
    const passed = stops.map(({ through }) => through === true);
    if (!passed.includes(true)) return true;
    return motorwayKm === 0 && !curvy && !roundTrip && !passed[0] && !passed[passed.length - 1];
  });
const isImageContentType = (contentType) =>
  contentType === 'image/jpeg' || contentType === 'image/png';

module.exports = {
  NAME_MAX_LENGTH,
  DESCRIPTION_MAX_LENGTH,
  textSchema,
  nameSchema,
  titleSchema,
  descriptionSchema,
  tourMetaSchema,
  tourMetaError,
  isUuid,
  listWithoutRepeats,
  idListSchema,
  invalidIdParams,
  isImageContentType,
  languageSchema,
  MAX_ROUTE_STOPS,
  MAX_MOTORWAY_KM,
  routeRequestSchema,
  routeWishSchema,
  stopSchema,
  SUPPORTED_LANGUAGE_CODES,
};
