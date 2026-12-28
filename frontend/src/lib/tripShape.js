// @ts-check

import { isDate } from './localDates.js';
import { isSafeLink } from './safeLink.js';
import { list, number, oneOf, shape, text, whole, written } from './shapes.js';
import { isCosts, isList, isPapers, money } from './tripHelperShape.js';
import {
  FUEL_RANGE_KM,
  MAX_AVOIDED,
  MAX_DAY_STOPS,
  MAX_LINE_POINTS,
  MAX_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_TRIP_CHARACTERS,
  MAX_TRIP_DAYS,
  MAX_TRIP_IDEAS,
  MAX_TRIP_STAYS,
} from './tripLimits.js';
import { helperParts } from './tripParts.js';

// What the API takes as a trip (functions/src/lib/tripSchema.js), for a file from someone else.

/** @typedef {import('./shapes.js').Check} Check */

const LAST_MINUTE_OF_DAY = 1439;
const MAX_REGIONS = 6;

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
const REGION_CODE = /^[A-Z]{2}-[A-Z0-9]{1,3}$/;
const isRegions = list(written(REGION_CODE), MAX_REGIONS, 1);
const area = {
  countryCode: written(/^[A-Z]{2}$/),
  regionCodes: (/** @type {any} */ value) =>
    isRegions(value) && new Set(value).size === value.length,
};

const ENDS = [
  shape({ kind: oneOf('stay'), stayId: id }),
  shape({ kind: oneOf('start') }),
  shape({ kind: oneOf('place'), ...place }, area),
  shape({ kind: oneOf('open') }),
];
/** @type {Check} */
const end = (value) => ENDS.some((isEnd) => isEnd(value));

const stop = shape(
  { id, ...place },
  { ...area, visitMinutes: whole(0, 1440), through: flag, filledUp: flag },
);
const stops = list(stop, MAX_DAY_STOPS);
const avoided = { avoidTolls: isTrueOrFalse, avoidFerries: isTrueOrFalse };
const roads = {
  motorwayKm,
  motorwayAt: oneOf('start', 'end', 'both'),
  curvy: isTrueOrFalse,
  ...avoided,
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
    ...area,
    bookedFrom: isDate,
    bookedNights: whole(1, MAX_TRIP_DAYS),
    phone: written(/^[+0-9 ()/.-]{3,30}$/),
    website: (value) => typeof value === 'string' && isSafeLink(value),
    checkInFromMinute: minute,
    checkInUntilMinute: minute,
    checkOutUntilMinute: minute,
    price: money,
    alternativeTo: id,
    wakeUpAt: shape(place, area),
  },
);
const idea = shape({ id, name: text(MAX_NAME_LENGTH, 1), note }, position);

const isTrip = shape(
  {
    kind: oneOf('trip'),
    name: text(MAX_NAME_LENGTH, 1),
    description: note,
    start: shape(place, area),
    defaults: shape(
      {
        departMinute: minute,
        breakMinutes,
        motorwayKm,
        curvy: isTrueOrFalse,
        longDayHours: number(1, 24),
      },
      { ...avoided, fuelRangeKm: whole(FUEL_RANGE_KM.min, FUEL_RANGE_KM.max) },
    ),
    days: list(day, MAX_TRIP_DAYS, 1),
    stays: list(stay, MAX_TRIP_STAYS),
    ideas: list(idea, MAX_TRIP_IDEAS),
    calendarSequence: whole(0, Number.MAX_SAFE_INTEGER),
  },
  { startDate: isDate, list: isList, costs: isCosts, papers: isPapers },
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
const usesIdsOnce = (trip) => {
  const { days, stays, ideas } = trip;
  const ids = [
    ...days,
    ...days.flatMap((each) => [...each.stops, ...(each.planB?.stops ?? [])]),
    ...stays,
    ...ideas,
    ...helperParts(trip),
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
  ...['startDate', 'bookedFrom', 'currency', 'countryCode'],
]);

/** @param {Trip} trip */
function isShortEnough(trip) {
  let length = 0;
  JSON.stringify(trip, (field, value) => {
    if (field === 'regionCodes') return undefined;
    if (typeof value === 'string' && !NO_TEXTS.has(field)) length += value.length;
    return value;
  });
  return length <= MAX_TRIP_CHARACTERS;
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
