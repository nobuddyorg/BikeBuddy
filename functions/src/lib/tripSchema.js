// @ts-check
'use strict';

const { z } = require('zod');
const {
  MAX_MOTORWAY_KM,
  nameSchema,
  titleSchema,
  descriptionSchema,
  stopSchema,
  idListSchema,
  listWithoutRepeats,
} = require('./validation');
const { routeDays } = require('./trip');
const { helperFields, helperParts, textsOfHelpers } = require('./tripHelperSchema');
const { flagSchema, moneySchema, phoneSchema, websiteSchema } = require('./tripValueSchemas');

// frontend/src/lib/tripLimits.js names the same limits.
const MAX_TRIP_DAYS = 42;
const MAX_ROUTE_DAYS = 28;
// With both ends as many places as the routing server takes in one request.
const MAX_DAY_STOPS = 8;
const MAX_DAY_TOURS = 5;
const MAX_TRIP_STAYS = 60;
const MAX_TRIP_IDEAS = 60;
const MAX_AVOIDED = 5;
const LAST_MINUTE_OF_DAY = 24 * 60 - 1;
const MAX_BREAK_MINUTES = 120;
const MAX_VISIT_MINUTES = 24 * 60;
const FUEL_RANGE_KM = { min: 50, max: 1000 };
// The country, its region, county and district of a place in Nominatim, at most.
const MAX_REGIONS = 6;
const FIRST_DATE = '2000-01-01';
const LAST_DATE = '2100-12-31';

const minuteSchema = z.int().min(0).max(LAST_MINUTE_OF_DAY);
const dateSchema = z.iso.date().refine((date) => date >= FIRST_DATE && date <= LAST_DATE);
const nightsSchema = z.int().min(1).max(MAX_TRIP_DAYS);
const motorwaySchema = z.number().min(0).max(MAX_MOTORWAY_KM);

const position = stopSchema.shape;
const positionSchema = z.strictObject(position);
// Where a place lies by ISO 3166, for the public holidays there; absent where it was not looked up.
const areaFields = {
  countryCode: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .optional(),
  regionCodes: listWithoutRepeats(z.string().regex(/^[A-Z]{2}-[A-Z0-9]{1,3}$/), {
    max: MAX_REGIONS,
    keyOf: (code) => code,
  })
    .min(1)
    .optional(),
};
// Nameless until its name is looked up.
const placeFields = { name: titleSchema, ...position, ...areaFields };
const placeSchema = z.strictObject(placeFields);

const endSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('stay'), stayId: z.uuid() }),
  z.strictObject({ kind: z.literal('start') }),
  z.strictObject({ kind: z.literal('place'), ...placeFields }),
  z.strictObject({ kind: z.literal('open') }),
]);

const tripStopSchema = z.strictObject({
  id: z.uuid(),
  ...placeFields,
  visitMinutes: z.int().min(0).max(MAX_VISIT_MINUTES).optional(),
  through: flagSchema,
  // The tank is full when the rider leaves there.
  filledUp: flagSchema,
});
const avoidedFields = {
  avoidTolls: z.boolean().optional(),
  avoidFerries: z.boolean().optional(),
};
const rideFields = {
  stops: z.array(tripStopSchema).max(MAX_DAY_STOPS),
  motorwayKm: motorwaySchema.optional(),
  motorwayAt: z.enum(['start', 'end', 'both']).optional(),
  curvy: z.boolean().optional(),
  ...avoidedFields,
  avoid: z.array(positionSchema).min(1).max(MAX_AVOIDED).optional(),
};
// Of both variants; one that names a stop that is gone says nothing any more, and does no harm.
const stopIdsSchema = idListSchema(2 * MAX_DAY_STOPS);
const daySchema = z.strictObject({
  id: z.uuid(),
  title: titleSchema,
  note: descriptionSchema,
  end: endSchema,
  ...rideFields,
  departMinute: minuteSchema.optional(),
  breakMinutes: z.int().min(0).max(MAX_BREAK_MINUTES).optional(),
  transfer: flagSchema,
  optional: flagSchema,
  skipped: flagSchema,
  planB: z.strictObject(rideFields).optional(),
  lineId: z.uuid().optional(),
  // The recorded rides of the day, and which of its stops were ticked off or left out on the way.
  tourIds: idListSchema(MAX_DAY_TOURS).optional(),
  done: stopIdsSchema.optional(),
  skippedStops: stopIdsSchema.optional(),
});
const staySchema = z.strictObject({
  id: z.uuid(),
  ...placeFields,
  address: titleSchema,
  note: descriptionSchema,
  status: z.enum(['idea', 'booked', 'toCancel', 'cancelled']),
  bookedFrom: dateSchema.optional(),
  bookedNights: nightsSchema.optional(),
  phone: phoneSchema.optional(),
  website: websiteSchema.optional(),
  checkInFromMinute: minuteSchema.optional(),
  checkInUntilMinute: minuteSchema.optional(),
  checkOutUntilMinute: minuteSchema.optional(),
  price: moneySchema.optional(),
  alternativeTo: z.uuid().optional(),
  wakeUpAt: placeSchema.optional(),
});
const ideaSchema = z.strictObject({
  id: z.uuid(),
  name: nameSchema,
  note: descriptionSchema,
  lat: position.lat.optional(),
  lon: position.lon.optional(),
});

const tripFields = {
  kind: z.literal('trip'),
  name: nameSchema,
  description: descriptionSchema,
  startDate: dateSchema.optional(),
  start: placeSchema,
  defaults: z.strictObject({
    departMinute: minuteSchema,
    breakMinutes: z.int().min(0).max(MAX_BREAK_MINUTES),
    motorwayKm: motorwaySchema,
    curvy: z.boolean(),
    ...avoidedFields,
    longDayHours: z.number().min(1).max(24),
    fuelRangeKm: z.int().min(FUEL_RANGE_KM.min).max(FUEL_RANGE_KM.max).optional(),
  }),
  days: z.array(daySchema).min(1).max(MAX_TRIP_DAYS),
  stays: z.array(staySchema).max(MAX_TRIP_STAYS),
  ideas: z.array(ideaSchema).max(MAX_TRIP_IDEAS),
  calendarSequence: z.int().min(0),
  ...helperFields,
};

/**
 * @typedef {z.infer<z.ZodObject<typeof tripFields>>} Trip
 * @typedef {Trip['days'][number]} Day
 */

/** @param {Day} day the stops of both its variants */
const allStopsOf = ({ stops, planB }) => [...stops, ...(planB?.stops ?? [])];

/** @param {Trip} trip */
function hasUniqueIds({ days, stays, ideas, ...others }) {
  const parts = [...days, ...days.flatMap(allStopsOf), ...stays, ...ideas, ...helperParts(others)];
  return new Set(parts.map(({ id }) => id)).size === parts.length;
}

/** @param {Trip} trip */
function namesItsOwnStays({ days, stays }) {
  const exists = (/** @type {string} */ stayId) => stays.some(({ id }) => id === stayId);
  return (
    days.every(({ end }) => end.kind !== 'stay' || exists(end.stayId)) &&
    stays.every(
      ({ id, alternativeTo }) =>
        alternativeTo === undefined || (alternativeTo !== id && exists(alternativeTo)),
    )
  );
}

/** @param {Trip} trip whether no ride was ridden on two of its days */
function usesToursOnce({ days }) {
  const tourIds = days.flatMap((day) => day.tourIds ?? []);
  return new Set(tourIds).size === tourIds.length;
}

const comeTogether = (one, other) => (one === undefined) === (other === undefined);

/** @param {Trip} trip */
const isWhole = ({ stays, ideas }) =>
  stays.every(({ bookedFrom, bookedNights }) => comeTogether(bookedFrom, bookedNights)) &&
  ideas.every(({ lat, lon }) => comeTogether(lat, lon));

// A line is ridden as it is, so nothing may ask for another road.
const ROAD_SETTINGS = /** @type {const} */ ([
  ...['transfer', 'curvy', 'motorwayKm', 'motorwayAt', 'avoid', 'avoidTolls', 'avoidFerries'],
]);
/** @param {Day} day */
const isPlainLine = (day) =>
  day.lineId === undefined ||
  (day.stops.length === 0 && ROAD_SETTINGS.every((setting) => day[setting] === undefined));

// In this order: a trip is read only once its stays are known to be there.
const RULES = [
  hasUniqueIds,
  usesToursOnce,
  namesItsOwnStays,
  isWhole,
  (/** @type {Trip} */ { days }) => days.every(isPlainLine),
  (/** @type {Trip} */ trip) => routeDays(trip).length <= MAX_ROUTE_DAYS,
];

/** @param {Trip} trip whether its parts fit together, which their shapes alone do not say */
const isConsistentTrip = (trip) => RULES.every((rule) => rule(trip));

/** @param {Trip} trip all that is written in it, with a gap where an optional text is not */
const textsOfTrip = ({ name, description, start, days, stays, ideas, ...others }) => [
  name,
  description,
  start.name,
  ...days.flatMap((day) => [
    day.title,
    day.note,
    /** @type {{ name?: string }} */ (day.end).name,
    ...allStopsOf(day).map((stop) => stop.name),
  ]),
  ...stays.flatMap((stay) => [
    stay.name,
    stay.address,
    stay.note,
    stay.phone,
    stay.website,
    stay.wakeUpAt?.name,
  ]),
  ...ideas.flatMap((idea) => [idea.name, idea.note]),
  ...textsOfHelpers(others),
];

module.exports = {
  MAX_TRIP_DAYS,
  MAX_ROUTE_DAYS,
  MAX_DAY_STOPS,
  MAX_DAY_TOURS,
  MAX_TRIP_STAYS,
  MAX_TRIP_IDEAS,
  MAX_AVOIDED,
  FUEL_RANGE_KM,
  LAST_MINUTE_OF_DAY,
  tripFields,
  isConsistentTrip,
  textsOfTrip,
};
