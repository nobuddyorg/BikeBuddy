// @ts-check
'use strict';

const { z } = require('zod');
const { textSchema } = require('./validation');

const MAX_PRICE = 1_000_000;
const MAX_LINK_LENGTH = 500;

// A flag is there or it is not, so that one state is not written in two ways.
const flagSchema = z.literal(true).optional();
// It becomes a `tel:` link, which can carry nothing else then.
const phoneSchema = z
  .string()
  .trim()
  .regex(/^[+0-9 ()/.-]{3,30}$/);

/** Whether a rider can be sent there: an https page, and no account's name or password in it. */
function isSafeLink(link) {
  if (!/^https:\/\/\S+$/.test(link) || !URL.canParse(link)) return false;
  const { username, password } = new URL(link);
  return username === '' && password === '';
}
const websiteSchema = textSchema.max(MAX_LINK_LENGTH).refine(isSafeLink);

const moneySchema = z.strictObject({
  amount: z.number().min(0).max(MAX_PRICE),
  currency: z.string().regex(/^[A-Z]{3}$/),
});

module.exports = { flagSchema, moneySchema, phoneSchema, websiteSchema };
