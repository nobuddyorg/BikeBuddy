// @ts-check

import { addDays, daysBetween } from './localDates.js';
import { MAX_TRIP_DAYS } from './tripLimits.js';

/** @typedef {import('./bookingDates.js').WrittenDate} WrittenDate */
/** @typedef {{ bookedFrom?: string, bookedNights?: number }} Nights */
/** @typedef {{ arrival?: WrittenDate, departure?: WrittenDate, counts: number[] }} Written `counts` as in "2 nights" */

const READINGS = /** @type {const} */ (['dayFirst', 'monthFirst']);

const isPossible = (/** @type {number} */ nights) => nights >= 1 && nights <= MAX_TRIP_DAYS;

/** The ways to read a date that make sense, the day before the month first. @param {WrittenDate} [date] */
const datesOf = (date) => READINGS.map((reading) => date?.[reading] ?? '').filter(Boolean);

/** @param {Omit<Written, 'counts'>} written @returns {Nights[]} */
function fromBothDates({ arrival, departure }) {
  if (!arrival || !departure) return [];
  return READINGS.map((reading) => ({
    bookedFrom: arrival[reading],
    bookedNights: daysBetween(arrival[reading], departure[reading]),
  })).filter(({ bookedNights }) => isPossible(bookedNights));
}

/** Whether one can arrive and leave so. @param {{ arrival: WrittenDate, departure: WrittenDate }} dates */
export const isStay = (dates) => fromBothDates(dates).length > 0;

/** @param {Written} written @returns {Nights[]} */
function fromOneDate({ arrival, departure, counts }) {
  const bookedNights = counts.find(isPossible);
  if (!bookedNights) return datesOf(arrival).map((bookedFrom) => ({ bookedFrom }));
  if (arrival) return datesOf(arrival).map((bookedFrom) => ({ bookedFrom, bookedNights }));
  return datesOf(departure).map((leaves) => ({
    bookedFrom: addDays(leaves, -bookedNights),
    bookedNights,
  }));
}

/**
 * The nights a booking is for.
 *
 * @param {Written & { isEnglish: boolean }} written
 * @returns {{ found: Nights, unclear: Nights }} `unclear` is another way to read it: the month
 *   first, which only an English text may mean, or another number of nights
 */
export function nightsOf({ isEnglish, ...written }) {
  const { counts } = written;
  const both = fromBothDates(written);
  const possible = both.length > 0 ? both : fromOneDate(written);
  const isStated = ({ bookedNights = 0 }) => counts.includes(bookedNights);

  const found = possible.find(isStated) ?? possible[0] ?? {};
  const other = possible.find(({ bookedFrom }) => bookedFrom !== found.bookedFrom);
  if (isEnglish && other && isStated(other) === isStated(found)) return { found, unclear: other };
  const [stated] = found.bookedFrom && !isStated(found) ? counts : [];
  return { found, unclear: stated ? { bookedNights: stated } : {} };
}
