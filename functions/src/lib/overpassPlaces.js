// @ts-check
'use strict';

const { z } = require('zod');
const { contactOf, withoutUnknown } = require('./osmTags');
const { stopSchema } = require('./validation');

/**
 * @typedef {{ lat: number, lon: number }} Position
 * @typedef {'fuel' | 'food' | 'viewpoint' | 'sight' | 'pass' | 'motorcycleShop' | 'campSite'} NearbyKind
 * @typedef {Position & { kind: NearbyKind, name: string, hours?: string, phone?: string,
 *   website?: string }} NearbyPlace `name` is '' where OpenStreetMap has none; `hours` are for people to
 *   read, as written there
 */

// The longest name a stop may carry in a trip; hours can be longer, and are cut as well.
const TEXT_MAX_LENGTH = 200;
const ANSWER_LIMIT_SECONDS = 10;
const MEMORY_LIMIT_BYTES = 32 * 1024 * 1024;

// The tags are fixed here: nothing of the query but the position comes from a request. Food is in every
// street, so its circle is small.
/**
 * @type {Record<NearbyKind, { tags: [string, string][], filter?: string, radiusMeters: number,
 *   most: number }>} `filter`: what each must have besides
 */
const KINDS = {
  fuel: { tags: [['amenity', 'fuel']], radiusMeters: 10_000, most: 40 },
  food: {
    tags: [
      ['amenity', 'cafe'],
      ['amenity', 'restaurant'],
    ],
    radiusMeters: 3000,
    most: 60,
  },
  viewpoint: { tags: [['tourism', 'viewpoint']], radiusMeters: 5500, most: 40 },
  // A ruin or an attraction without a name is mostly a wall or a board.
  sight: {
    tags: [
      ['tourism', 'attraction'],
      ['historic', 'castle'],
      ['historic', 'monastery'],
      ['historic', 'monument'],
      ['historic', 'ruins'],
    ],
    filter: '["name"]',
    radiusMeters: 5500,
    most: 60,
  },
  pass: { tags: [['mountain_pass', 'yes']], radiusMeters: 10_000, most: 40 },
  motorcycleShop: { tags: [['shop', 'motorcycle']], radiusMeters: 10_000, most: 40 },
  campSite: { tags: [['tourism', 'camp_site']], radiusMeters: 10_000, most: 40 },
};
const NEARBY_KINDS = /** @type {NearbyKind[]} */ (Object.keys(KINDS));

/** What Overpass is asked for. @param {{ kind: NearbyKind, at: Position }} lookup */
function nearbyQuery({ kind, at: { lat, lon } }) {
  const { tags, filter = '', radiusMeters, most } = KINDS[kind];
  const wanted = tags.map(
    ([key, value]) => `nwr["${key}"="${value}"]${filter}(around:${radiusMeters},${lat},${lon});`,
  );
  return [
    `[out:json][timeout:${ANSWER_LIMIT_SECONDS}][maxsize:${MEMORY_LIMIT_BYTES}];`,
    `(${wanted.join('')});`,
    `out tags center ${most};`,
  ].join('');
}

const cut = (text) => text?.slice(0, TEXT_MAX_LENGTH);

const tagsSchema = z.record(z.string(), z.string()).default({});
const elementSchema = z.union([
  // A building or an area has its centre.
  z.object({ center: stopSchema, tags: tagsSchema }).transform(({ center, tags }) => ({
    ...center,
    tags,
  })),
  stopSchema.extend({ tags: tagsSchema }),
]);
/** @typedef {z.infer<typeof elementSchema>} Element */

/** Nothing for what cannot be read. @param {unknown} element @returns {Element[]} */
function readElement(element) {
  const { success, data } = elementSchema.safeParse(element);
  return success ? [data] : [];
}

/** @param {Element} element */
const isOpenToAll = ({ tags }) => !['no', 'private'].includes(tags.access);

/** @param {Element} element @param {NearbyKind} kind @returns {NearbyPlace} */
function toPlace({ lat, lon, tags }, kind) {
  return {
    kind,
    // Never the operator, who may be a person.
    name: cut(tags.name ?? tags.brand ?? ''),
    lat,
    lon,
    ...withoutUnknown({ hours: cut(tags.opening_hours), ...contactOf(tags) }),
  };
}

/**
 * @param {{ elements: unknown[] }} answer of Overpass
 * @param {NearbyKind} kind
 * @returns {{ places: NearbyPlace[], isCut: boolean }} in no order; `isCut`: there are more, and these
 *   need not be the nearest
 */
const toNearbyPlaces = ({ elements }, kind) => ({
  places: elements
    // As many as were asked for, whatever came.
    .slice(0, KINDS[kind].most)
    .flatMap(readElement)
    .filter(isOpenToAll)
    .map((element) => toPlace(element, kind)),
  isCut: elements.length >= KINDS[kind].most,
});

module.exports = { NEARBY_KINDS, nearbyQuery, toNearbyPlaces };
