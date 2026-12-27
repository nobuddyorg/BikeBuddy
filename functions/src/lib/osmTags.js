// @ts-check
'use strict';

const { phoneSchema, websiteSchema } = require('./tripValueSchemas');

// What OpenStreetMap's tags say, taken over only as a trip can store it.

/**
 * Of several values, which OpenStreetMap parts by semicolons, the first that can be stored.
 *
 * @param {any} schema @param {string | undefined} text
 */
const firstValid = (schema, text) =>
  text
    ?.split(';')
    .map((part) => schema.safeParse(part))
    .find(({ success }) => success)?.data;

/** The number to call and the page of what these tags are about. @param {Record<string, string>} tags */
const contactOf = (tags) => ({
  phone: firstValid(phoneSchema, tags.phone ?? tags['contact:phone']),
  website: firstValid(websiteSchema, tags.website ?? tags['contact:website']),
});

const withoutUnknown = (facts) =>
  Object.fromEntries(Object.entries(facts).filter(([, value]) => value !== undefined));

module.exports = { contactOf, withoutUnknown };
