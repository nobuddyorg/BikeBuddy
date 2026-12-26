// @ts-check

import { activeDays, readDays, stayIdOf } from './tripDays.js';
import { proposed } from './tripOperations.js';
import { allStops } from './tripParts.js';

/** @typedef {import('./tripParts.js').Trip} Trip */
/** @typedef {import('./tripParts.js').Day} Day */
/** @typedef {import('./tripDays.js').Place} Place */
/** @typedef {import('./tripDays.js').End} End */
/** @typedef {import('./tripDays.js').Stay} Stay */

/** @param {Place} one @param {Place} other */
const isSamePlace = (one, other) =>
  one.name === other.name && one.lat === other.lat && one.lon === other.lon;

/** Where the trip sets off when it is turned round: a night ferry would leave there. @param {Trip} trip @param {{ day: Day, to: any }} last @returns {Place} */
function turnedStart(trip, { day, to }) {
  const stay = trip.stays.find(({ id }) => id === stayIdOf(day));
  const { lat, lon } = to;
  if (!stay) return { name: to.name, lat, lon };
  return { name: stay.wakeUpAt ? stay.address : stay.name, lat, lon };
}

// One hotel can be in a trip twice, as after a booking that was cancelled.
const LIKELIEST_FIRST = ['booked', 'idea', 'toCancel', 'cancelled'];

/** The start as the end of the last day: the stay there, where the trip was turned round before. @param {Trip} trip @returns {End} */
function endAtStart({ start, stays }) {
  const there = stays.filter((stay) => isSamePlace(start, stay.wakeUpAt ?? stay));
  const [stay] = LIKELIEST_FIRST.flatMap((status) => there.filter((one) => one.status === status));
  return stay ? { kind: 'stay', stayId: stay.id } : { kind: 'place', ...start };
}

/** @type {Record<string, string>} */
const OTHER_SIDE = { start: 'end', end: 'start' };

/** @param {Day} day @param {End} end */
const turnedDay = (day, end) => ({
  dayId: day.id,
  stopIds: allStops(day)
    .map(({ id }) => id)
    .toReversed(),
  end,
  ...(day.motorwayAt && { motorwayAt: OTHER_SIDE[day.motorwayAt] }),
  ...(day.planB?.motorwayAt && { planBMotorwayAt: OTHER_SIDE[day.planB.motorwayAt] }),
});

/** A night ferry goes the other way: where it arrived is where it leaves. @param {Stay} stay */
const turnedStay = ({ id, address, lat, lon, wakeUpAt }) => ({
  stayId: id,
  ...(wakeUpAt && {
    address: wakeUpAt.name,
    lat: wakeUpAt.lat,
    lon: wakeUpAt.lon,
    wakeUpAt: { name: address, lat, lon },
  }),
});

/**
 * The whole trip the other way: each day ends where it started. Twice gives the trip back. Refused as
 * `openEnd` while it is not known where the trip ends.
 *
 * @param {Trip} trip
 */
export function reverseTrip(trip) {
  if (trip.days.some(({ lineId }) => lineId)) return { refused: 'exactLine' };
  const active = activeDays(trip);
  const last = readDays(trip)[active.length - 1];
  if (last.day.end.kind === 'open') return { refused: 'openEnd' };
  const staysHome = last.day.end.kind === 'start';
  const start = turnedStart(trip, last);
  const turnedEnd = (/** @type {End} */ end) => {
    if (staysHome) return end;
    if (end.kind === 'start') return { kind: /** @type {const} */ ('place'), ...trip.start };
    return isSamePlace(/** @type {Place} */ (end), start)
      ? { kind: /** @type {const} */ ('start') }
      : end;
  };
  // Of the last end, where it now starts, none is left.
  /** @type {End[]} */
  const ends = [
    staysHome ? { kind: 'start' } : endAtStart(trip),
    ...active.map(({ end }) => turnedEnd(end)),
  ];
  // A skipped day is in no chain: it keeps its end and finds its place again.
  const endOf = (/** @type {Day} */ day) => (day.skipped ? day.end : ends[active.indexOf(day)]);
  return proposed(trip, {
    kind: 'turnTrip',
    start,
    days: trip.days.toReversed().map((day) => turnedDay(day, endOf(day))),
    stays: trip.stays.map(turnedStay),
  });
}
