// @ts-check
'use strict';

const { toHits, toPlaces } = require('./nominatimPlaces');
const { contactOf, withoutUnknown } = require('./osmTags');
const { hopBetween } = require('./routeGeometry');
const { LAST_MINUTE_OF_DAY } = require('./tripSchema');

const MAX_STAYS = 12;
// `15:00`, `15:00-22:00` or `15:00+`; anything else is for people to read.
const TIMES = /^([01]?\d|2[0-3]):([0-5]\d)(?:\+|\s?[-–]\s?(\d{1,2}):([0-5]\d))?$/;

/**
 * A place to sleep; what OpenStreetMap says of it is taken over only as a trip can store it.
 *
 * @typedef {import('./nominatimPlaces').Place & { phone?: string, website?: string,
 *   checkInFromMinute?: number, checkInUntilMinute?: number, checkOutUntilMinute?: number }} Stay
 */

/** @param {string | undefined} text @returns {number[]} minutes: none, one, or from and until */
function minutesIn(text) {
  const match = text?.trim().match(TIMES);
  if (!match) return [];
  const [hour, minute, untilHour, untilMinute] = match.slice(1).map(Number);
  const times = [hour * 60 + minute, untilHour * 60 + untilMinute];
  return times.filter((time) => time <= LAST_MINUTE_OF_DAY);
}

/** @param {Record<string, string> | null | undefined} extraTags */
function factsOf(extraTags) {
  const tags = extraTags ?? {};
  const [checkInFrom, checkInUntil] = minutesIn(tags.check_in);
  return {
    ...contactOf(tags),
    checkInFromMinute: checkInFrom,
    checkInUntilMinute: checkInUntil > checkInFrom ? checkInUntil : undefined,
    checkOutUntilMinute: minutesIn(tags.check_out).at(-1),
  };
}

/**
 * @param {any[]} answer Nominatim's hits, each read by itself: two houses of one name both stay
 * @returns {Stay[]}
 */
const toStays = (answer) =>
  answer.flatMap((hit) =>
    toPlaces(toHits([hit])).map((place) => ({
      ...place,
      ...withoutUnknown(factsOf(hit.extratags)),
    })),
  );

/** @param {Stay[]} stays @param {{ lat: number, lon: number }} at */
function nearestStays(stays, at) {
  const metersTo = ({ lat, lon }) => hopBetween([at.lat, at.lon], [lat, lon]).meters;
  return stays.toSorted((left, right) => metersTo(left) - metersTo(right)).slice(0, MAX_STAYS);
}

module.exports = { toStays, nearestStays };
