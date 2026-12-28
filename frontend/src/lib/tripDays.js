// @ts-check

import { lineColour } from './lineColours.js';
import { addDays } from './localDates.js';

/** @typedef {{ lat: number, lon: number }} Position */
/** @typedef {Position & { name: string } & import('./placeArea.js').Area} Place */
/** @typedef {{ kind: 'stay' | 'start' | 'place' | 'open', stayId?: string } & Partial<Place>} End */
/** @typedef {Place & { id: string, visitMinutes?: number, through?: true, filledUp?: true }} Stop */
/** @typedef {{ motorwayKm?: number, motorwayAt?: 'start' | 'end' | 'both', curvy?: boolean, avoidTolls?: boolean, avoidFerries?: boolean, avoid?: Position[] }} RouteSettings */
/** @typedef {RouteSettings & { stops: Stop[] }} Variant */
/**
 * @typedef {Variant & {
 *   id: string, title: string, note: string, end: End, departMinute?: number, breakMinutes?: number,
 *   transfer?: true, optional?: true, skipped?: true, planB?: Variant, lineId?: string,
 *   tourIds?: string[], done?: string[], skippedStops?: string[],
 * }} Day `tourIds` are its recorded rides, the others ids of its stops: ticked, and left out on the way
 */
/**
 * @typedef {Place & {
 *   id: string, address: string, note: string, status: 'idea' | 'booked' | 'toCancel' | 'cancelled',
 *   bookedFrom?: string, bookedNights?: number, phone?: string, website?: string,
 *   checkInFromMinute?: number, checkInUntilMinute?: number, checkOutUntilMinute?: number,
 *   price?: { amount: number, currency: string }, alternativeTo?: string, wakeUpAt?: Place,
 * }} Stay
 */
/** @typedef {{ id: string, name: string, note: string } & Partial<Position>} Idea */
/**
 * @typedef {{
 *   departMinute: number, breakMinutes: number, motorwayKm: number, curvy: boolean, longDayHours: number,
 *   fuelRangeKm?: number, avoidTolls?: boolean, avoidFerries?: boolean,
 * }} TripDefaults `fuelRangeKm`: how far a full tank lasts
 */
/** @typedef {{ amount: number, currency: string }} Money */
/** @typedef {{ id: string, text: string, group: string, done?: true }} ListItem `group` is '' for none */
/**
 * @typedef {{
 *   id: string, name: string, stayId?: string, isFuel?: true, planned?: Money, paid?: Money,
 * }} CostLine one about a hotel or the fuel says only what was paid; the hotel may be gone
 */
/** @typedef {{ people?: number, litresPer100Km?: number, pricePerLitre?: Money, lines: CostLine[] }} Costs */
/** @typedef {{ id: string, name: string, url: string }} Paper */
/**
 * @typedef {{
 *   kind: string, name: string, description: string, startDate?: string, start: Place,
 *   defaults: TripDefaults, days: Day[], stays: Stay[], ideas: Idea[], calendarSequence: number,
 *   list?: ListItem[], costs?: Costs, papers?: Paper[],
 *   cover?: { tourId: string, imageId: string }, archived?: boolean,
 * }} Trip
 */
/** @typedef {{ unknown: true }} Unknown */
/** @typedef {'ride' | 'loop' | 'rest' | 'open'} DayKind */
/** @typedef {{ stayId: string, dayIds: string[], arrives: string, nights: number }} Run the nights in a row at a stay */

/** @type {Unknown} */
const UNKNOWN = { unknown: true };

/** The days that count: a skipped one has no date, no place in the chain and no route. @param {Trip} trip */
export const activeDays = (trip) => trip.days.filter(({ skipped }) => !skipped);

/** The stay a day ends at, '' for any other end. @param {{ end: End }} day */
export const stayIdOf = ({ end }) => end.stayId ?? '';

/** @param {Trip} trip @param {string} stayId @returns {any} */
const stayOf = (trip, stayId) => trip.stays.find(({ id }) => id === stayId);

/** @param {Trip} trip @param {End} end @returns {any} */
function endPlace(trip, end) {
  if (end.kind === 'start') return trip.start;
  if (end.kind === 'open') return UNKNOWN;
  if (end.kind === 'place') return { name: end.name, lat: end.lat, lon: end.lon };
  const { lat, lon } = stayOf(trip, String(end.stayId));
  return { lat, lon };
}

/** @param {Trip} trip @param {{ day: Day, before?: Day }} neighbours */
function dayStart(trip, { day, before }) {
  if (!before) return trip.start;
  const nightAt = stayIdOf(before);
  // After a night ferry the morning is elsewhere.
  const morning = nightAt && nightAt !== stayIdOf(day) && stayOf(trip, nightAt).wakeUpAt;
  return morning || endPlace(trip, before.end);
}

/** @param {{ day: Day, from: any, to: any }} reading @returns {DayKind} */
function kindOf({ day, from, to }) {
  const isKnown = !from.unknown && !to.unknown;
  const isRound = isKnown && from.lat === to.lat && from.lon === to.lon;
  if (day.lineId) return isRound ? 'loop' : 'ride';
  if (!isKnown) return 'open';
  if (!isRound) return 'ride';
  return day.stops.length > 0 ? 'loop' : 'rest';
}

/**
 * Each active day with its places and its kind. A day stores only where it ends, so two neighbours
 * never disagree about the hotel.
 *
 * @param {Trip} trip
 * @returns {{ day: Day, from: any, to: any, kind: DayKind }[]}
 */
export function readDays(trip) {
  return activeDays(trip).map((day, index, days) => {
    const from = dayStart(trip, { day, before: days[index - 1] });
    const to = endPlace(trip, day.end);
    return { day, from, to, kind: kindOf({ day, from, to }) };
  });
}

/** @param {Trip} trip @returns {{ dayId: string, from: Place | Position | Unknown, to: Place | Position | Unknown }[]} */
export const dayEnds = (trip) =>
  readDays(trip).map(({ day, from, to }) => ({ dayId: day.id, from, to }));

/** '' for a day that is skipped or not there. @param {Trip} trip @param {string} dayId @returns {DayKind | ''} */
export const dayKind = (trip, dayId) =>
  readDays(trip).find(({ day }) => day.id === dayId)?.kind ?? '';

/**
 * Whether a night there can only split the day: a stop is still ahead, or the day leads back, and its
 * night is elsewhere on purpose.
 *
 * @param {Trip} trip @param {{ dayId: string, leg: number }} spot `leg` counts the stops of the day before it
 */
export const isBeforeTheEnd = (trip, { dayId, leg }) =>
  readDays(trip).some(
    ({ day, kind }) =>
      day.id === dayId && (leg < day.stops.length || day.end.kind === 'start' || kind === 'loop'),
  );

/** The days that have a route. @param {Trip} trip */
export const routedDays = (trip) =>
  readDays(trip).flatMap(({ day, kind }) => (kind === 'ride' || kind === 'loop' ? [day] : []));

/** @param {Trip} trip @returns {Map<string, string>} by day id, empty as long as the trip has no date */
export function dayDates(trip) {
  const { startDate } = trip;
  if (!startDate) return new Map();
  return new Map(activeDays(trip).map(({ id }, index) => [id, addDays(startDate, index)]));
}

/** The number of a day is its place in the calendar of the trip, never the count of rides. @param {Trip} trip */
export const dayNumbers = (trip) =>
  new Map(activeDays(trip).map(({ id }, index) => [id, index + 1]));

/** Only days with a route take a colour, so two neighbouring rides always differ. @param {Trip} trip */
export const dayColours = (trip) =>
  new Map(routedDays(trip).map(({ id }, index) => [id, lineColour(index)]));

/** The place of a night away from home; '' while it is open. @param {Day} day */
const nightPlace = ({ end: { stayId, lat, lon, kind } }) =>
  kind === 'place' ? `${lat},${lon}` : (stayId ?? '');

/** Whoever is home already and stays there. @param {Day} day @param {Day} before */
const isRestAtHome = ({ end, stops, lineId }, before) =>
  end.kind === 'start' && before.end.kind === 'start' && stops.length === 0 && !lineId;

/** @param {Day[]} run @param {Day} day */
const continues = (run, day) =>
  isRestAtHome(day, run[run.length - 1]) ||
  (nightPlace(day) !== '' && nightPlace(day) === nightPlace(run[0]));

/**
 * The days in a row that end at the same stay or place: they belong together. Days that lead home are
 * each their own, with the days of rest there behind them.
 *
 * @param {Trip} trip
 */
export function nightRuns(trip) {
  /** @type {Day[][]} */
  const runs = [];
  for (const day of activeDays(trip)) {
    const run = runs.at(-1);
    if (run && continues(run, day)) run.push(day);
    else runs.push([day]);
  }
  return runs;
}

const idsOf = (/** @type {Day[]} */ days) => days.map(({ id }) => id);

/** @param {Trip} trip @returns {Run[]} */
export function nightsAt(trip) {
  const dates = dayDates(trip);
  return nightRuns(trip)
    .filter(([first]) => stayIdOf(first))
    .map((days) => ({
      stayId: stayIdOf(days[0]),
      dayIds: idsOf(days),
      arrives: dates.get(days[0].id) ?? '',
      nights: days.length,
    }));
}

/** The nights in a row a day belongs to: only its own if it is skipped. @param {Trip} trip @param {string} dayId */
export const runDayIds = (trip, dayId) =>
  nightRuns(trip)
    .map(idsOf)
    .find((dayIds) => dayIds.includes(dayId)) ?? [dayId];

/** The rest days in the run of this day, for the stepper. @param {Trip} trip @param {string} dayId */
export const restDayIds = (trip, dayId) =>
  runDayIds(trip, dayId).filter((id) => dayKind(trip, id) === 'rest');

/** @param {{ isFirst: boolean, isLast: boolean }} place */
function motorwaySide({ isFirst, isLast }) {
  if (isFirst && isLast) return 'both';
  return isLast ? 'end' : 'start';
}

/**
 * What applies to a day that says nothing itself. A day without a route has no motorway of its own
 * yet: which one it will be decides that.
 *
 * @param {Trip} trip @param {string} dayId
 */
export function inheritedSettings(trip, dayId) {
  const { departMinute, breakMinutes, motorwayKm, curvy } = trip.defaults;
  const { avoidTolls = false, avoidFerries = false } = trip.defaults;
  const routed = routedDays(trip).map(({ id }) => id);
  const place = routed.indexOf(dayId);
  const isFirst = place === 0;
  const isLast = place === routed.length - 1;
  const always = {
    departMinute,
    breakMinutes,
    curvy,
    avoidTolls,
    avoidFerries,
    avoid: [],
    transfer: false,
    optional: false,
    skipped: false,
  };
  if (place === -1) return always;
  return {
    ...always,
    motorwayKm: isFirst || isLast ? motorwayKm : 0,
    motorwayAt: motorwaySide({ isFirst, isLast }),
  };
}

/** What the roads of a day are to be without. @param {Trip} trip @param {string} dayId */
export function avoidedOn(trip, dayId) {
  const day = trip.days.find(({ id }) => id === dayId);
  const { avoidTolls, avoidFerries } = { ...inheritedSettings(trip, dayId), ...day };
  return { avoidTolls, avoidFerries };
}
