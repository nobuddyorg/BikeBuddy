// @ts-check
'use strict';

const { z } = require('zod');
const { NEARBY_KINDS } = require('./overpassPlaces');
const { languageSchema, stopSchema } = require('./validation');

// The search field's maxlength must match the upper limit.
const PLACE_TEXT_MIN_LENGTH = 2;
const PLACE_TEXT_MAX_LENGTH = 200;

const textSearchSchema = z.object({
  text: z.string().trim().min(PLACE_TEXT_MIN_LENGTH).max(PLACE_TEXT_MAX_LENGTH),
  near: stopSchema.optional(),
  language: languageSchema,
});
const around = { at: stopSchema, language: languageSchema };
const staysSchema = z.object({ ...around, stays: z.literal(true) });
const townSchema = z.object({ ...around, town: z.literal(true) });
const nearbySchema = z.object({ kind: z.enum(NEARBY_KINDS), at: stopSchema });
// A kind of place this version does not know is no wish for a name.
const positionSchema = z.object({ ...around, kind: z.never().optional() });

/**
 * A text to search for, `near` the map's centre; around a position: places to sleep, the town, or what
 * a rider stops for; or a position to name. That one last, as it would take any of the others for one.
 */
const placeLookupSchema = z.union([
  textSearchSchema,
  staysSchema,
  townSchema,
  nearbySchema,
  positionSchema,
]);

module.exports = { placeLookupSchema };
