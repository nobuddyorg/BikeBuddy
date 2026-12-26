// @ts-check
'use strict';

const { z } = require('zod');
const { nameSchema, listWithoutRepeats, idListSchema } = require('./validation');

// What a collection can hold at most, so one ride too many can always be taken out.
const MAX_LEFT_OUT = 200;
const LONGEST_KM = 100_000;

const kilometresSchema = z.number().positive().max(LONGEST_KM);
const latitudeSchema = z.number().min(-90).max(90);
const longitudeSchema = z.number().min(-180).max(180);
const regionSchema = z
  .strictObject({
    south: latitudeSchema,
    west: longitudeSchema,
    north: latitudeSchema,
    east: longitudeSchema,
  })
  .refine(({ south, west, north, east }) => south <= north && west <= east);

const isInOrder = ({ minKm = 0, maxKm = LONGEST_KM }) => minKm <= maxKm;
/** Without a condition nothing may be left out: there is no rule then. */
const saysWhatFits = (rule) =>
  !('leftOut' in rule) || Object.keys(rule).some((field) => field !== 'leftOut');

/**
 * Which rides belong to a collection by themselves; the app reads it, the API only checks its shape and
 * size. `{}` says that there is none any more.
 */
const ruleSchema = z
  .strictObject({
    year: z.int().min(1970).max(2100).optional(),
    months: listWithoutRepeats(z.int().min(1).max(12), {
      max: 12,
      keyOf: (month) => String(month),
    })
      .refine(({ length }) => length > 0)
      .optional(),
    region: regionSchema.optional(),
    minKm: kilometresSchema.optional(),
    maxKm: kilometresSchema.optional(),
    name: nameSchema.optional(),
    leftOut: idListSchema(MAX_LEFT_OUT).optional(),
  })
  .refine((rule) => isInOrder(rule) && saysWhatFits(rule));

/** @typedef {z.infer<typeof ruleSchema>} Rule */

/**
 * The rule a save leaves: a page from before there were rules names none, and must not end one.
 *
 * @param {{ rule?: Rule }} stored @param {{ rule?: Rule }} saved
 * @returns {{ rule?: Rule }} nothing where there is none
 */
function ruleAfter(stored, saved) {
  const rule = saved.rule ?? stored.rule ?? {};
  return Object.keys(rule).length > 0 ? { rule } : {};
}

module.exports = { MAX_LEFT_OUT, ruleSchema, ruleAfter };
