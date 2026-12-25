// @ts-check

import { isDate } from './localDates.js';
import { isSafeLink } from './safeLink.js';

// What the API takes as a trip (functions/src/lib/tripSchema.js), for a file from someone else.

/** @typedef {(value: any) => boolean} Check */

const MAX_NAME_LENGTH = 200;
const MAX_NOTE_LENGTH = 2000;
const MAX_TRIP_DAYS = 42;
const MAX_DAY_STOPS = 8;
const MAX_TRIP_STAYS = 60;
const MAX_TRIP_IDEAS = 60;
const MAX_AVOIDED = 5;
const MAX_TEXT_LENGTH = 100_000;
const LAST_MINUTE_OF_DAY = 1439;
const MAX_LINE_POINTS = 5000;

/** @param {number} most @param {number} [least] @returns {Check} */
const text =
  (most, least = 0) =>
  (value) =>
    typeof value === 'string' && value.length <= most && value.trim().length >= least;
/** @param {number} least @param {number} most @returns {Check} */
const number = (least, most) => (value) =>
  typeof value === 'number' && value >= least && value <= most;
/** @param {number} least @param {number} most @returns {Check} */
const whole = (least, most) => (value) => Number.isInteger(value) && number(least, most)(value);
/** @param {RegExp} pattern @returns {Check} */
const written = (pattern) => (value) => typeof value === 'string' && pattern.test(value);
/** @param {unknown[]} values @returns {Check} */
const oneOf =
  (...values) =>
  (value) =>
    values.includes(value);
/** @param {Check} check @param {number} most @param {number} [least] @returns {Check} */
const list =
  (check, most, least = 0) =>
  (value) =>
    Array.isArray(value) && value.length >= least && value.length <= most && value.every(check);

/** Nothing but these fields. @param {Record<string, Check>} required @param {Record<string, Check>} [optional] @returns {Check} */
function shape(required, optional = {}) {
  const checks = new Map(Object.entries({ ...optional, ...required }));
  return (value) =>
    typeof value === 'object' &&
    value !== null &&
    Object.keys(required).every((field) => Object.hasOwn(value, field)) &&
    Object.entries(value).every(([field, held]) => checks.get(field)?.(held) === true);
}

const name = text(MAX_NAME_LENGTH);
const note = text(MAX_NOTE_LENGTH);
// Read ids are replaced by new ones, so they only have to differ.
const id = text(36, 1);
const minute = whole(0, LAST_MINUTE_OF_DAY);
const motorwayKm = number(0, 100);
const breakMinutes = whole(0, 120);
const flag = oneOf(true);
const isTrueOrFalse = oneOf(true, false);
const position = { lat: number(-90, 90), lon: number(-180, 180) };
const place = { name, ...position };

const ENDS = [
  shape({ kind: oneOf('stay'), stayId: id }),
  shape({ kind: oneOf('start') }),
  shape({ kind: oneOf('place'), ...place }),
  shape({ kind: oneOf('open') }),
];
/** @type {Check} */
const end = (value) => ENDS.some((isEnd) => isEnd(value));

const stop = shape({ id, ...place }, { visitMinutes: whole(0, 1440), through: flag });
const stops = list(stop, MAX_DAY_STOPS);
const roads = {
  motorwayKm,
  motorwayAt: oneOf('start', 'end', 'both'),
  curvy: isTrueOrFalse,
  avoid: list(shape(position), MAX_AVOIDED, 1),
};
const day = shape(
  { id, title: name, note, stops, end },
  {
    ...roads,
    departMinute: minute,
    breakMinutes,
    transfer: flag,
    optional: flag,
    skipped: flag,
    planB: shape({ stops }, roads),
    lineId: id,
  },
);
const stay = shape(
  {
    id,
    ...place,
    address: name,
    note,
    status: oneOf('idea', 'booked', 'toCancel', 'cancelled'),
  },
  {
    bookedFrom: isDate,
    bookedNights: whole(1, MAX_TRIP_DAYS),
    phone: written(/^[+0-9 ()/.-]{3,30}$/),
    website: (value) => typeof value === 'string' && isSafeLink(value),
    checkInFromMinute: minute,
    checkInUntilMinute: minute,
    checkOutUntilMinute: minute,
    price: shape({
      amount: number(0, 1_000_000),
      currency: written(/^[A-Z]{3}$/),
    }),
    alternativeTo: id,
    wakeUpAt: shape(place),
  },
);
const idea = shape({ id, name: text(MAX_NAME_LENGTH, 1), note }, position);

const isTrip = shape(
  {
    kind: oneOf('trip'),
    name: text(MAX_NAME_LENGTH, 1),
    description: note,
    start: shape(place),
    defaults: shape({
      departMinute: minute,
      breakMinutes,
      motorwayKm,
      curvy: isTrueOrFalse,
      longDayHours: number(1, 24),
    }),
    days: list(day, MAX_TRIP_DAYS, 1),
    stays: list(stay, MAX_TRIP_STAYS),
    ideas: list(idea, MAX_TRIP_IDEAS),
    calendarSequence: whole(0, Number.MAX_SAFE_INTEGER),
  },
  { startDate: isDate },
);

const point = (/** @type {any} */ value) =>
  Array.isArray(value) && value.length === 2 && position.lat(value[0]) && position.lon(value[1]);
const isLine = shape({
  lineId: id,
  points: list(point, MAX_LINE_POINTS, 2),
  heights: list(whole(-500, 9000), MAX_LINE_POINTS),
});

/** @typedef {Record<string, any>} Trip */

/** @param {Trip} trip */
const usesIdsOnce = ({ days, stays, ideas }) => {
  const ids = [
    ...days,
    ...days.flatMap((each) => [...each.stops, ...(each.planB?.stops ?? [])]),
    ...stays,
    ...ideas,
  ].map((part) => part.id);
  return new Set(ids).size === ids.length;
};

/** @param {Trip} trip */
function namesItsStays({ days, stays }) {
  const ids = stays.map((each) => each.id);
  return (
    days.every(({ end: { kind, stayId } }) => kind !== 'stay' || ids.includes(stayId)) &&
    stays.every(
      ({ id: own, alternativeTo }) =>
        alternativeTo === undefined || (alternativeTo !== own && ids.includes(alternativeTo)),
    )
  );
}

const ROAD_FIELDS = ['transfer', ...Object.keys(roads)];
/** One without the other says nothing. @param {object} part @param {string} one @param {string} other */
const together = (part, one, other) => one in part === other in part;

/** @param {Trip} trip */
const isWhole = ({ days, stays, ideas }) =>
  stays.every((each) => together(each, 'bookedFrom', 'bookedNights')) &&
  ideas.every((each) => together(each, 'lat', 'lon')) &&
  // A line is ridden as it is, so nothing may ask for another road.
  days.every(
    (each) =>
      each.lineId === undefined ||
      (each.stops.length === 0 && !ROAD_FIELDS.some((field) => field in each)),
  );

// Everything else a trip holds as text is written by the rider.
const NO_TEXTS = new Set([
  ...['id', 'stayId', 'lineId', 'alternativeTo', 'kind', 'status', 'motorwayAt'],
  ...['startDate', 'bookedFrom', 'currency'],
]);

/** @param {Trip} trip */
function isShortEnough(trip) {
  let length = 0;
  JSON.stringify(trip, (field, value) => {
    if (typeof value === 'string' && !NO_TEXTS.has(field)) length += value.length;
    return value;
  });
  return length <= MAX_TEXT_LENGTH;
}

const RULES = [usesIdsOnce, namesItsStays, isWhole, isShortEnough];

/**
 * Whether the API takes this as a trip, but for the number of days with a route, which it counts.
 *
 * @param {unknown} value
 */
export const isTripShape = (value) =>
  isTrip(value) && RULES.every((rule) => rule(/** @type {Trip} */ (value)));

/** Lines as the API stores them. @type {Check} */
export const areLines = list(
  (line) =>
    isLine(line) && (line.heights.length === 0 || line.heights.length === line.points.length),
  MAX_TRIP_DAYS,
);
