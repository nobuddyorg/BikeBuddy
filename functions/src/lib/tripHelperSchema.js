// @ts-check
'use strict';

const { z } = require('zod');
const { flagSchema, moneySchema, websiteSchema } = require('./tripValueSchemas');
const { nameSchema, titleSchema } = require('./validation');

// What helps to plan a trip and is no part of its days. frontend/src/lib/tripLimits.js names the same
// limits.
const MAX_LIST_ITEMS = 100;
const MAX_COST_LINES = 100;
const MAX_PAPERS = 30;
const MAX_PEOPLE = 20;
const MAX_LITRES_PER_100_KM = 50;

// To pack or to do, in groups by the name the rider gave them.
const listItemSchema = z.strictObject({
  id: z.uuid(),
  text: nameSchema,
  group: titleSchema,
  done: flagSchema,
});
// One about a hotel or the fuel holds only what was paid: the app knows what is planned. A hotel that is
// gone was still paid for, so its line stays, and does no harm.
const costLineSchema = z.strictObject({
  id: z.uuid(),
  name: titleSchema,
  stayId: z.uuid().optional(),
  isFuel: flagSchema,
  planned: moneySchema.optional(),
  paid: moneySchema.optional(),
});
const costsSchema = z.strictObject({
  people: z.int().min(1).max(MAX_PEOPLE).optional(),
  litresPer100Km: z.number().min(0).max(MAX_LITRES_PER_100_KM).optional(),
  pricePerLitre: moneySchema.optional(),
  lines: z.array(costLineSchema).max(MAX_COST_LINES),
});
const paperSchema = z.strictObject({ id: z.uuid(), name: nameSchema, url: websiteSchema });

const helperFields = {
  list: z.array(listItemSchema).max(MAX_LIST_ITEMS).optional(),
  costs: costsSchema.optional(),
  papers: z.array(paperSchema).max(MAX_PAPERS).optional(),
};

/** What a page from before these fields does not send, and must not take out. */
const HELPER_FIELDS = Object.keys(helperFields);

/** @typedef {z.infer<z.ZodObject<typeof helperFields>>} Helpers */

/** @typedef {{ id: string, text?: string, group?: string, name?: string, url?: string }} HelperPart */

/** @param {Helpers} trip all that has an id @returns {HelperPart[]} */
const helperParts = ({ list, costs, papers }) =>
  [list, costs?.lines, papers].flatMap(
    (/** @type {HelperPart[] | undefined} */ parts) => parts ?? [],
  );

/** @param {Helpers} trip all that is written there, with a gap where a part does not have it */
const textsOfHelpers = (trip) =>
  helperParts(trip).flatMap(({ text, group, name, url }) => [text, group, name, url]);

module.exports = {
  MAX_LIST_ITEMS,
  MAX_COST_LINES,
  MAX_PAPERS,
  MAX_PEOPLE,
  MAX_LITRES_PER_100_KM,
  HELPER_FIELDS,
  helperFields,
  helperParts,
  textsOfHelpers,
};
