// @ts-check
'use strict';

const { z } = require('zod');
const { languageSchema, stopSchema } = require('./validation');

// The search field's maxlength must match the upper limit.
const PLACE_TEXT_MIN_LENGTH = 2;
const PLACE_TEXT_MAX_LENGTH = 200;

const textSearchSchema = z.object({
  text: z.string().trim().min(PLACE_TEXT_MIN_LENGTH).max(PLACE_TEXT_MAX_LENGTH),
  near: stopSchema.optional(),
  language: languageSchema,
});
const positionSchema = z.object({ at: stopSchema, language: languageSchema });
const staysSchema = positionSchema.extend({ stays: z.literal(true) });

/** A text to search for, `near` the map's centre; places to sleep around a position; or one to name. */
const placeLookupSchema = z.union([textSearchSchema, staysSchema, positionSchema]);

module.exports = { placeLookupSchema };
