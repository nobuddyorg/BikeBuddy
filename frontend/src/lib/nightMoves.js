// @ts-check

import { detourKm, roadKm } from './detour.js';
import { AREA_FIELDS } from './placeArea.js';
import { MAX_NAME_LENGTH } from './tripLimits.js';
import { cutText } from './format.js';
import { editStay, setNight } from './tripChanges.js';
import { dayNumbers, readDays, runDayIds, stayIdOf } from './tripDays.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {import('./tripDays.js').Stay} Stay */
/** @typedef {import('./tripDays.js').Position} Position */
/** @typedef {import('./tripChanges.js').Scope} Scope */
/** @typedef {{ dayId: string, place: Position }} Neighbour a day beside the night, and where it leads on that side */
/** @typedef {{ dayIds: string[], at?: Position, before?: Neighbour, after?: Neighbour }} Night `at` is not known while it is open */
/** @typedef {{ dayId: string, km: number, isWhole: boolean }} DayChange `isWhole`: all the way, as no night is known to compare with */
/**
 * @typedef {Position & Partial<Pick<Stay, 'phone' | 'website' | 'checkInFromMinute' | 'checkInUntilMinute'
 *   | 'checkOutUntilMinute' | 'countryCode' | 'regionCodes'>> & { name?: string, detail?: string }} FoundPlace as a search answers it, or only
 *   a position on the map
 */

const FOUND_FACTS = /** @type {const} */ ([
  'phone',
  'website',
  'checkInFromMinute',
  'checkInUntilMinute',
  'checkOutUntilMinute',
]);
const OWN_DETAILS = [...FOUND_FACTS, 'price', 'bookedFrom', 'wakeUpAt'];

/** The nights a choice is about. @param {Trip} trip @param {{ dayId: string, scope: Scope }} choice */
export const chosenNights = (trip, { dayId, scope }) =>
  scope === 'run' ? runDayIds(trip, dayId) : [dayId];

/**
 * The nights after these days in a row, with the places before and behind that they are reached from. A
 * day that keeps an exact line does not change with its hotel, so it is left out.
 *
 * @param {Trip} trip @param {string[]} dayIds
 * @returns {Night}
 */
export function nightOf(trip, dayIds) {
  const readings = readDays(trip);
  const first = readings.findIndex(({ day }) => day.id === dayIds[0]);
  // Deleted or skipped on another device meanwhile.
  if (first === -1) return { dayIds };
  const { day, from, to } = readings[first];
  const next = readings[first + dayIds.length];
  const isKnown = (/** @type {any} */ place) => !place.unknown;
  const before = { dayId: day.id, place: day.stops.at(-1) ?? from };
  const after = next && { dayId: next.day.id, place: next.day.stops[0] ?? next.to };
  return {
    dayIds,
    ...(isKnown(to) && { at: to }),
    ...(!day.lineId && isKnown(before.place) && { before }),
    ...(after && !next.day.lineId && isKnown(after.place) && { after }),
  };
}

/**
 * About how much longer or shorter the days beside a night get with it at `place`.
 *
 * @param {Night} night @param {Position} place
 * @returns {DayChange[]}
 */
export function nightChanges({ at, before, after }, place) {
  const change =
    at && detourKm({ route: { from: before?.place, night: at, to: after?.place }, place });
  /** @param {Neighbour | undefined} neighbour @param {number | undefined} km @returns {DayChange[]} */
  const changeOf = (neighbour, km) =>
    neighbour
      ? [
          {
            dayId: neighbour.dayId,
            km: km ?? Math.round(roadKm(neighbour.place, place)),
            isWhole: km === undefined,
          },
        ]
      : [];
  return [...changeOf(before, change?.before), ...changeOf(after, change?.after)];
}

/** What a stay takes over from a place that was found. @param {FoundPlace} place */
function factsOf(place) {
  const { name = '', detail = '', lat, lon } = place;
  const facts = [...FOUND_FACTS, ...AREA_FIELDS].filter((field) => place[field] !== undefined);
  return {
    name: cutText(name, MAX_NAME_LENGTH),
    address: cutText(detail, MAX_NAME_LENGTH),
    lat,
    lon,
    .../** @type {Partial<Stay>} */ (
      Object.fromEntries(facts.map((field) => [field, place[field]]))
    ),
  };
}

/** @param {FoundPlace} place @param {string} id @returns {Stay} not booked yet */
export const stayFrom = (place, id) => ({ id, ...factsOf(place), note: '', status: 'idea' });

/** A mere place to sleep, with nothing that would be lost; `editStay` itself keeps a booking. @param {Stay} stay */
const isBare = (stay) => stay.note === '' && !OWN_DETAILS.some((field) => field in stay);

/**
 * Sleeps elsewhere. A hotel of the trip at that place is taken again, so nights in a row there belong
 * together. A mere place moves; a hotel that is booked or has details of its own stays in the trip, to
 * be cancelled or as an alternative.
 *
 * @param {Trip} trip
 * @param {{ dayId: string, place: FoundPlace, scope: Scope, newStayId: string }} move
 */
export function moveNight(trip, { dayId, place, scope, newStayId }) {
  const known = trip.stays.find(
    ({ status, lat, lon }) => status !== 'cancelled' && lat === place.lat && lon === place.lon,
  );
  const stay = known ?? stayFrom(place, newStayId);
  const nights = chosenNights(trip, { dayId, scope });
  const stayId = trip.days.filter(({ id }) => id === dayId).map(stayIdOf)[0];
  const current = trip.stays.find(({ id }) => id === stayId);
  const isAllOfIt = trip.days.every((day) => stayIdOf(day) !== stayId || nights.includes(day.id));
  if (!known && current && isAllOfIt && isBare(current)) {
    return editStay(trip, { stayId: current.id, changes: factsOf(place), newStayId });
  }
  return setNight(trip, { dayId, stay, scope });
}

/**
 * Says what the days beside a night get out of a place.
 *
 * @param {{ translate: (key: string, values?: Record<string, string | number>) => string, locale: string }} language
 */
export function createNightWords({ translate, locale }) {
  const written = (/** @type {'exceptZero' | 'auto'} */ signDisplay) =>
    new Intl.NumberFormat(locale, { style: 'unit', unit: 'kilometer', signDisplay });
  const [difference, distance] = [written('exceptZero'), written('auto')];

  /** @param {Trip} trip @param {DayChange[]} changes @returns {string[]} "Day 1: about +12 km" */
  return (trip, changes) => {
    const numbers = dayNumbers(trip);
    return changes.map(({ dayId, km, isWhole }) => {
      const number = Number(numbers.get(dayId));
      if (km === 0 && !isWhole) return translate('trip.dayUnchanged', { number });
      const change = (isWhole ? distance : difference).format(km);
      return translate('trip.dayChange', { number, change });
    });
  };
}
