// @ts-check

import { placeOnLine } from './dayLine.js';
import { distanceKm } from './earthDistance.js';
import { phoneLink } from './navigationLinks.js';
import { AREA_FIELDS } from './placeArea.js';
import { isSafeLink } from './safeLink.js';

/** @typedef {import('./tripDays.js').Position} Position */
/** @typedef {import('./dayLine.js').DayLine} DayLine */
/** @typedef {'fuel' | 'food' | 'viewpoint' | 'sight' | 'pass' | 'motorcycleShop' | 'campSite' | 'hotel'} NearbyKind */
/**
 * @typedef {import('./nightMoves.js').FoundPlace & { kind: NearbyKind, name: string, hours?: string }} NearbyPlace
 *   as `lookUpNearby` answers it; only a hotel has more than hours, phone and website
 */
/**
 * @typedef {NearbyPlace & { distanceKm: number, fromRouteKm?: number, stopIndex: number }} FoundPlace
 *   `distanceKm` as the crow flies from where the rider asked; `stopIndex` its place among the stops
 */
/**
 * @typedef {{ at: Position, leg: number, way?: { line: DayLine, km: number } }} Asked where the rider
 *   asked: `leg` counts the stops before it; `way` is the route of the day, where it has one
 */

/** @type {NearbyKind[]} in the order they are offered */
export const NEARBY_KINDS = [
  'fuel',
  'food',
  'viewpoint',
  'sight',
  'pass',
  'motorcycleShop',
  'campSite',
  'hotel',
];

/** @type {NearbyKind[]} */
const TO_SLEEP_AT = ['campSite', 'hotel'];

/** @param {{ kind: NearbyKind }} place */
export const isToSleepAt = ({ kind }) => TO_SLEEP_AT.includes(kind);

/** What a night takes over from a hotel, besides what every place can have. */
const HOTEL_FACTS = /** @type {const} */ ([
  'checkInFromMinute',
  'checkInUntilMinute',
  'checkOutUntilMinute',
  ...AREA_FIELDS,
]);

const METRES_PER_KM = 1000;
const MOST_PLACES = 12;
/** Most passes on a map are saddles of footpaths; one the road goes over is this near to it. */
const PASS_ON_ROUTE_METRES = 200;
// Farther along, it is another part of the day that comes by here again.
const SAME_STRETCH_KM = 20;

// Unseen characters can turn the text around them.
const UNSEEN = /[\s\p{Cc}\p{Bidi_Control}]+/gu;
const SEEN = /[\p{L}\p{N}\p{P}\p{S}]/u;

/** What anybody can write into OpenStreetMap, as one line, or ''. @param {string} text */
function plainText(text) {
  const line = text.replace(UNSEEN, ' ').trim();
  return SEEN.test(line) ? line : '';
}

/** Only what can be shown and opened without harm. @param {NearbyPlace} place @returns {NearbyPlace} */
function withoutTricks({ kind, name, lat, lon, ...found }) {
  const { detail = '', hours = '', phone, website } = found;
  const [detailText, hoursText] = [detail, hours].map(plainText);
  const facts = HOTEL_FACTS.filter((field) => found[field] !== undefined);
  return {
    kind,
    name: plainText(name),
    lat,
    lon,
    ...Object.fromEntries(facts.map((field) => [field, found[field]])),
    ...(detailText && { detail: detailText }),
    ...(hoursText && { hours: hoursText }),
    ...(phone && phoneLink(phone) && { phone: phone.trim() }),
    ...(website && isSafeLink(website) && { website }),
  };
}

/**
 * Hotels come from another search, which answers the twelve nearest and not whether there are more.
 *
 * @param {{ places: Omit<NearbyPlace, 'kind'>[] }} answer
 */
export const hotelsNearby = ({ places }) => ({
  places: places.map((place) => ({ ...place, kind: /** @type {const} */ ('hotel') })),
  isCut: places.length >= MOST_PLACES,
});

/** @param {Position} place @param {Asked} asked */
function besideWay(place, { leg, way }) {
  if (!way) return { stopIndex: leg };
  const beside = placeOnLine(way.line, place);
  const isSameStretch = Math.abs(beside.km - way.km) <= SAME_STRETCH_KM;
  return { fromRouteKm: distanceKm(place, beside), stopIndex: isSameStretch ? beside.leg : leg };
}

/** @param {FoundPlace} place */
const isUseful = ({ kind, fromRouteKm = Infinity }) =>
  kind !== 'pass' || Math.round(fromRouteKm * METRES_PER_KM) <= PASS_ON_ROUTE_METRES;

/**
 * The nearest places of an answer, the nearest first and at most twelve; of passes only those the route
 * goes over.
 *
 * @param {{ places: NearbyPlace[], isCut: boolean }} answer in any order @param {Asked} asked
 * @returns {{ places: FoundPlace[], isMore: boolean }} `isMore`: there are others near here
 */
export function nearestPlaces({ places, isCut }, asked) {
  const useful = places
    .map((place) => ({
      ...withoutTricks(place),
      distanceKm: distanceKm(asked.at, place),
      ...besideWay(place, asked),
    }))
    .filter(isUseful)
    .sort((one, other) => one.distanceKm - other.distanceKm);
  return { places: useful.slice(0, MOST_PLACES), isMore: isCut || useful.length > MOST_PLACES };
}
