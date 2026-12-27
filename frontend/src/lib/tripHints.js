// @ts-check

import { addDays, daysBetween } from './localDates.js';
import { setDaySettings, takeRestDays } from './tripBlocks.js';
import { setStartDate } from './tripChanges.js';
import { activeDays, dayDates } from './tripDays.js';
import { proposed } from './tripOperations.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {import('./tripParts.js').Operation} Operation */
/** @typedef {import('./dayLoad.js').Load} Load */
/** @typedef {ReturnType<typeof import('./bookingFit.js').bookingFit>} BookingFit */
/** @typedef {{ stayId: string, dayId: string, booking: BookingFit }} Fit `dayId` is the day the stay is reached, '' without one */
/**
 * `values` are what weather, closed roads and the range of the tank found, raw, for the sentence (weatherWords.js).
 *
 * @typedef {{
 *   kind: string, dayId?: string, stayId?: string, operation?: Operation | { refused: string },
 *   dialog?: string, values?: import('./weatherWords.js').WeatherValues,
 * }} Hint
 */

const LATE_BOOKING_DAYS = 14;
const EARLIEST_START_MINUTE = 6 * 60;
const QUARTER_MINUTES = 15;

/** What is found outside the trip, by how pressing it is. */
const CLOSED = ['closedRoad', 'noWayRound'];
const DANGEROUS = ['storm', 'thunderstorm', 'ice', 'slippery', 'frost'];
const UNPLEASANT = ['rain', 'dryStart', 'dryOrder'];
const GOOD_TO_KNOW = ['fuelGap'];

/** @param {Trip} trip @param {string} dayId @returns {any} */
const dayOf = (trip, dayId) => trip.days.find(({ id }) => id === dayId);

/** Curves are only looked for on a day without stops. @param {Trip} trip @param {string} dayId */
function hasCurves(trip, dayId) {
  const { curvy = trip.defaults.curvy, stops } = dayOf(trip, dayId);
  return curvy && stops.length === 0;
}

/** Refused where the day has no curves to give up. @param {Trip} trip @param {string} dayId */
const lessCurvy = (trip, dayId) =>
  setDaySettings(trip, { dayId, settings: hasCurves(trip, dayId) ? { curvy: false } : {} });

/** @param {Trip} trip @param {string} dayId */
const shorterRide = (trip, dayId) =>
  hasCurves(trip, dayId)
    ? lessCurvy(trip, dayId)
    : setDaySettings(trip, { dayId, settings: { transfer: true } });

/** @param {Trip} trip @param {{ dayId: string, minutes: number }} late */
function inTime(trip, { dayId, minutes }) {
  const { departMinute = trip.defaults.departMinute } = dayOf(trip, dayId);
  const earlier = Math.floor((departMinute - minutes) / QUARTER_MINUTES) * QUARTER_MINUTES;
  return earlier < EARLIEST_START_MINUTE
    ? shorterRide(trip, dayId)
    : setDaySettings(trip, { dayId, settings: { departMinute: earlier } });
}

/** Another start date, if it is still to come and right for every booking. @param {Trip} trip @param {{ fits: Fit[], today: string }} known @returns {Hint[]} */
function otherDates(trip, { fits, today }) {
  const shifts = fits.flatMap(({ booking }) => {
    if (booking.kind === 'otherDate') return [daysBetween(booking.arrives, booking.bookedFrom)];
    return ['fits', 'tooFewNights', 'tooManyNights'].includes(booking.kind) ? [0] : [];
  });
  if (new Set(shifts).size !== 1) return [];
  const date = addDays(String(trip.startDate), shifts[0]);
  if (date < today) return [];
  return fits
    .filter(({ booking }) => booking.kind === 'otherDate')
    .map(({ stayId }) => ({ kind: 'otherDate', stayId, operation: setStartDate(trip, { date }) }));
}

/** A day of rest less, if that is enough: only for too few nights there is a count to compare. @param {Trip} trip @param {Fit[]} fits @returns {Hint[]} */
const missingNights = (trip, fits) =>
  fits.flatMap(({ stayId, dayId, booking }) => {
    const { needed, booked } = /** @type {{ needed: number, booked: number }} */ (booking);
    const operation = takeRestDays(trip, { dayId, count: needed - booked });
    const isEnough = 'dayIds' in operation && operation.dayIds.length === needed - booked;
    return isEnough ? [{ kind: 'tooFewNights', stayId, operation }] : [];
  });

/** @param {Trip} trip @param {{ today: string, features: string[] }} now @returns {Hint[]} */
function openNights(trip, { today, features }) {
  const { startDate } = trip;
  const isSoon = startDate && daysBetween(today, startDate) <= LATE_BOOKING_DAYS;
  if (!isSoon || !features.includes('moveNight')) return [];
  return activeDays(trip)
    .filter(({ end }) => end.kind === 'open')
    .map(({ id }) => ({ kind: 'openNight', dayId: id, dialog: 'moveNight' }));
}

/** @param {Trip} trip @param {{ kind: string, stayId: string, status: string }} change @returns {Hint} */
const newStatus = (trip, { kind, stayId, status }) => ({
  kind,
  stayId,
  operation: proposed(trip, { kind: 'changeStay', stayId, changes: { status } }),
});

/**
 * What is worth a look, the most pressing first. Each comes with the operation that settles it, or
 * names the dialog that does; what the page cannot settle is not said. Days that are over are left out.
 *
 * @param {{
 *   trip: Trip, loads: Map<string, Load[]>, fits: Fit[], today: string, features: string[], found?: Hint[],
 * }} known `today` is the rider's 'YYYY-MM-DD', `features` the dialogs this page has, `found` what
 *   weather, closed roads and the range of the tank have to say, in any order
 * @returns {Hint[]}
 */
export function tripHints({ trip, loads, fits, today, features, found = [] }) {
  const dates = dayDates(trip);
  const isAhead = (/** @type {string} */ dayId) => (dates.get(dayId) ?? today) >= today;
  const ahead = fits.filter(({ dayId }) => isAhead(dayId));

  /** @param {Load['kind']} kind @param {(trip: Trip, load: any) => Hint['operation']} wayOut @returns {Hint[]} */
  const ofLoad = (kind, wayOut) =>
    [...loads].flatMap(([dayId, found]) =>
      found
        .filter((load) => load.kind === kind && isAhead(dayId))
        .map((load) => ({ kind, dayId, operation: wayOut(trip, { ...load, dayId }) })),
    );
  const foundOf = (/** @type {string[]} */ kinds) =>
    kinds.flatMap((wanted) =>
      found.filter(({ kind, dayId }) => kind === wanted && isAhead(String(dayId))),
    );

  const hints = [
    ...ofLoad('afterCheckIn', inTime),
    ...otherDates(trip, { fits: ahead, today }),
    ...missingNights(trip, ahead),
    ...foundOf(CLOSED),
    ...ofLoad('long', (_trip, { dayId }) => shorterRide(trip, dayId)),
    ...foundOf(DANGEROUS),
    ...openNights(trip, { today, features }).filter(({ dayId }) => isAhead(String(dayId))),
    ...fits
      .filter(({ booking }) => booking.kind === 'unused')
      .map(({ stayId }) => newStatus(trip, { kind: 'unused', stayId, status: 'toCancel' })),
    ...trip.stays
      .filter(({ status }) => status === 'toCancel')
      .map(({ id }) => newStatus(trip, { kind: 'toCancel', stayId: id, status: 'cancelled' })),
    ...foundOf(UNPLEASANT),
    ...ofLoad('uneven', (_trip, { dayId }) => lessCurvy(trip, dayId)),
    ...foundOf(GOOD_TO_KNOW),
  ];
  const wayOutOf = (/** @type {Hint} */ { dayId, dialog, operation }) =>
    JSON.stringify([dayId, dialog, operation]);
  const isFirstToSay = (/** @type {Hint} */ hint) =>
    hint === hints.find((other) => wayOutOf(other) === wayOutOf(hint));
  return hints
    .filter(({ operation }) => !operation || !('refused' in operation))
    .filter(isFirstToSay);
}
